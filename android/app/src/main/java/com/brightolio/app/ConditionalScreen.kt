package com.brightolio.app

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject

/**
 * E-08 in the app: orders that wait for conditions on the practice account (the website's public/cond-core.js and
 * pages/conditional.js, /api/paper/conditional). Every condition must be true at the same check; the server checks
 * them every minute and places the practice order once they are. It shows each check, met or not.
 */
object Cond {
    val KINDS = listOf("price" to "A price", "indicator" to "An indicator", "move" to "Another symbol's move today", "time" to "Time of day")
    val STUDIES = listOf("rsi" to "RSI", "sma" to "Simple average", "ema" to "Exponential average")
    const val MAX = 3
    data class C(val kind: String = "price", val symbol: String = "", val dir: String = "above", val value: String = "", val study: String = "rsi", val n: String = "14", val at: String = "10:00")
    data class Row(val text: String, val now: String, val met: Boolean)
    data class Preview(val orderText: String, val rows: List<Row>, val readyNow: Boolean, val from: String)
    data class Item(val id: Long, val orderText: String, val conds: List<String>, val status: String, val note: String, val expiresAt: Long, val checkedAt: Long)
    data class Check(val at: Long, val met: Boolean)
    fun cond(c: C, orderSymbol: String) = JSONObject().put("kind", c.kind).apply {
        val s = c.symbol.trim().uppercase().ifEmpty { orderSymbol.trim().uppercase() }
        when (c.kind) {
            "time" -> put("at", c.at.trim())
            "indicator" -> { put("symbol", s).put("dir", c.dir).put("study", c.study).put("n", c.n.trim().toIntOrNull() ?: 0); if (c.study == "rsi") put("value", c.value.trim().toDoubleOrNull() ?: JSONObject.NULL) }
            else -> put("symbol", s).put("dir", c.dir).put("value", c.value.trim().toDoubleOrNull() ?: JSONObject.NULL)
        }
    }
    fun body(symbol: String, side: String, qty: String, limit: String?, conds: List<C>, days: String) = JSONObject()
        .put("order", JSONObject().put("symbol", symbol.trim().uppercase()).put("side", side).put("qty", qty.trim().toDoubleOrNull() ?: 0.0)
            .put("type", if (limit != null) "limit" else "market").apply { if (limit != null) put("limit_price", limit.trim().toDoubleOrNull() ?: 0.0) })
        .put("conds", JSONArray(conds.map { cond(it, symbol) })).put("days", days.trim().toIntOrNull() ?: 30)
    fun preview(o: JSONObject) = Preview(o.optString("orderText"), o.optJSONArray("rows")?.objects().orEmpty().map { Row(it.optString("text"), it.optString("now"), it.optBoolean("met")) }, o.optBoolean("readyNow"), o.optString("from"))
    fun items(o: JSONObject) = o.optJSONArray("orders")?.objects().orEmpty().map {
        Item(it.optLong("id"), it.optString("orderText"), it.optJSONArray("conds")?.let { a -> (0 until a.length()).map { i -> a.optString(i) } }.orEmpty(), it.optString("status"), it.optString("note").takeUnless { n -> n == "null" }.orEmpty(), it.optLong("expiresAt"), it.optLong("checkedAt"))
    }
    fun checks(o: JSONObject) = o.optJSONArray("checks")?.objects().orEmpty().map { Check(it.optLong("at"), it.optBoolean("met")) }
    fun status(s: String) = when (s) { "waiting" -> "Waiting"; "sending" -> "Placing"; "placed", "sent", "done" -> "Placed"; "cancelled" -> "Cancelled"; "expired" -> "Ended unplaced"; "failed", "refused" -> "Refused"; else -> s.replaceFirstChar { it.uppercase() } }
}

@Composable
fun ConditionalScreen(start: String? = null) {
    val app = LocalApp.current
    var making by rememberSaveable { mutableStateOf(start != null) }
    val list = rememberLoaded("cond", app.version, everyMs = 30_000) { Cond.items(Api.obj("/paper/conditional")) }
    var open by remember { mutableStateOf<Long?>(null) }
    var cancel by remember { mutableStateOf<Cond.Item?>(null) }
    val act = rememberAction()
    cancel?.let { c ->
        AlertDialog(onDismissRequest = { cancel = null }, title = { Text("Cancel this order?") }, text = { Text(c.orderText) },
            confirmButton = { TextButton({ cancel = null; act.run { Api.call("DELETE", "/paper/conditional/${c.id}"); list.refresh(); "Cancelled" } }) { Text("Cancel it") } },
            dismissButton = { TextButton({ cancel = null }) { Text("Keep it") } })
    }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Orders on a condition") { if (making) making = false else app.back() }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = 20.dp)) {
            Banner("Practice money. The order is placed once every condition is true at the same check, checked every minute. A value that is missing never counts as true.", MaterialTheme.colorScheme.primary)
            if (making) NewConditional(start) { making = false; list.refresh() }
            else {
                GradientButton("New order on a condition", Modifier.padding(vertical = 10.dp).fillMaxWidth()) { making = true }
                ActionResult(act)
                val l = list.data
                when {
                    l == null && list.error == null -> SkeletonRows(3)
                    l == null -> Problem(list.error ?: "", list::refresh)
                    l.isEmpty() -> Text("No orders on a condition yet.", color = Pal.muted, modifier = Modifier.padding(vertical = 8.dp))
                    else -> for (o in l) Glass(Modifier.padding(vertical = 6.dp).fillMaxWidth().pressable(label = o.orderText) { open = if (open == o.id) null else o.id }) {
                        Row { Text(o.orderText, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f)); Tag(Cond.status(o.status), if (o.status == "waiting") MaterialTheme.colorScheme.primary else Pal.muted) }
                        Text("When " + o.conds.joinToString(" and "), style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 4.dp))
                        if (o.note.isNotBlank()) Text(o.note, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 4.dp))
                        Text(listOfNotNull(o.checkedAt.takeIf { it > 0 }?.let { "Last checked ${Admin.date(it)}" }, o.expiresAt.takeIf { it > 0 && o.status == "waiting" }?.let { "waits until ${Admin.date(it)}" }).joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 4.dp))
                        if (open == o.id) Checks(o.id)
                        if (o.status == "waiting") SoftButton("Cancel", Modifier.padding(top = 8.dp), tint = Pal.down) { cancel = o }
                    }
                }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun Checks(id: Long) {
    val d = rememberLoaded("condchecks", id) { Cond.checks(Api.obj("/paper/conditional/$id")) }
    val c = d.data
    when {
        c == null && d.error == null -> SkeletonRows(2)
        c == null -> Problem(d.error ?: "", d::refresh)
        c.isEmpty() -> Text("Not checked yet.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
        else -> Column(Modifier.padding(top = 6.dp)) {
            Text("${c.size} checks, ${c.count { it.met }} with every condition true", style = MaterialTheme.typography.labelLarge)
            for (x in c.take(12)) Text("${Admin.date(x.at)} · ${if (x.met) "all true" else "not yet"}", style = MaterialTheme.typography.bodySmall, color = if (x.met) Pal.up else Pal.muted)
        }
    }
}

@Composable
private fun NewConditional(start: String?, done: () -> Unit) {
    var symbol by rememberSaveable { mutableStateOf(SymLinks.clean(start)) }
    var side by rememberSaveable { mutableStateOf("buy") }
    var qty by rememberSaveable { mutableStateOf("") }
    var limit by rememberSaveable { mutableStateOf(false) }
    var price by rememberSaveable { mutableStateOf("") }
    var days by rememberSaveable { mutableStateOf("30") }
    var conds by remember { mutableStateOf(listOf(Cond.C())) }
    var pv by remember { mutableStateOf<Cond.Preview?>(null) }
    val act = rememberAction()
    fun body() = Cond.body(symbol, side, qty, if (limit) price else null, conds, days)
    val p = pv
    if (p != null) {
        Glass(Modifier.padding(vertical = 10.dp).fillMaxWidth()) {
            Text(p.orderText, style = MaterialTheme.typography.titleMedium)
            Text("When all of these are true at the same check:", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
            for (r in p.rows) Column(Modifier.padding(top = 6.dp)) {
                Text(r.text); Text("Now: ${r.now} · ${if (r.met) "true" else "not yet"}", style = MaterialTheme.typography.bodySmall, color = if (r.met) Pal.up else Pal.muted)
            }
            if (p.readyNow) Banner("Every condition is true now, so the order is placed at the next check, within a minute.", Pal.warn, Modifier.padding(top = 8.dp))
            Text("It waits up to ${days.trim()} days and ends unplaced after that. Cancel it any time.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(vertical = 8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SoftButton("Back", Modifier.weight(1f), enabled = !act.busy) { pv = null }
                GradientButton("Set the order", Modifier.weight(1f), busy = act.busy) { act.run { Api.post("/paper/conditional", body()); done(); null } }
            }
            ActionResult(act)
        }
        return
    }
    Section("The order", modifier = Modifier.padding(top = 10.dp)) {
        Input(symbol, { symbol = it.uppercase().filter { c -> c.isLetterOrDigit() || c == '.' || c == '/' }.take(15) }, "Symbol")
        Segmented(listOf("buy", "sell"), side, { if (it == "buy") "Buy" else "Sell" }, Modifier.padding(top = 8.dp)) { side = it }
        Input(qty, { qty = it.filter { c -> c.isDigit() || c == '.' }.take(12) }, "Shares", Modifier.padding(top = 8.dp), number = true)
        Segmented(listOf(false, true), limit, { if (it) "Limit" else "Market" }, Modifier.padding(top = 8.dp)) { limit = it }
        if (limit) Input(price, { price = it.filter { c -> c.isDigit() || c == '.' }.take(12) }, "Limit price", Modifier.padding(top = 8.dp), number = true)
    }
    conds.forEachIndexed { i, c ->
        fun set(x: Cond.C) { conds = conds.toMutableList().also { it[i] = x } }
        Section(if (i == 0) "When" else "And", modifier = Modifier.padding(top = 10.dp)) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) { for ((k, n) in Cond.KINDS) Pill(n, c.kind == k) { set(c.copy(kind = k)) } }
            if (c.kind != "time") {
                Input(c.symbol, { set(c.copy(symbol = it.uppercase().filter { ch -> ch.isLetterOrDigit() || ch == '.' || ch == '/' }.take(14))) }, "Symbol", Modifier.padding(top = 8.dp), hint = symbol.ifBlank { "The order's symbol" })
                if (c.kind == "indicator") {
                    Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) { for ((k, n) in Cond.STUDIES) Pill(n, c.study == k) { set(c.copy(study = k)) } }
                    Input(c.n, { set(c.copy(n = it.filter { ch -> ch.isDigit() }.take(3))) }, "Days (2 to 200)", Modifier.padding(top = 8.dp), number = true)
                }
                Segmented(listOf("above", "below"), c.dir, { if (it == "above") "Above" else "Below" }, Modifier.padding(top = 8.dp)) { set(c.copy(dir = it)) }
                if (!(c.kind == "indicator" && c.study != "rsi")) Input(c.value, { set(c.copy(value = it.filter { ch -> ch.isDigit() || ch == '.' || ch == '-' }.take(12))) },
                    when (c.kind) { "move" -> "Move today, in %"; "indicator" -> "RSI level (1 to 99)"; else -> "Price" }, Modifier.padding(top = 8.dp), number = true)
            } else Input(c.at, { set(c.copy(at = it.filter { ch -> ch.isDigit() || ch == ':' }.take(5))) }, "Time, New York (HH:MM)", Modifier.padding(top = 8.dp), hint = "9:30 to 15:55 for stocks")
            if (conds.size > 1) SoftButton("Remove", Modifier.padding(top = 8.dp), tint = Pal.muted) { conds = conds.toMutableList().also { it.removeAt(i) } }
        }
    }
    if (conds.size < Cond.MAX) SoftButton("Add a condition", Modifier.padding(top = 8.dp).fillMaxWidth()) { conds = conds + Cond.C() }
    Input(days, { days = it.filter { c -> c.isDigit() }.take(2) }, "Waits up to (days, 1 to 90)", Modifier.padding(top = 10.dp), number = true)
    GradientButton("Check it", Modifier.padding(vertical = 10.dp).fillMaxWidth(), busy = act.busy, enabled = symbol.isNotBlank()) {
        act.run { pv = Cond.preview(Api.post("/paper/conditional/preview", body())); null }
    }
    ActionResult(act)
}
