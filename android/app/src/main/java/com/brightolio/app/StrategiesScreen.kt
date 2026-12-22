@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoGraph
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import org.json.JSONObject

/** The member's saved strategies (GET /api/library) and the orders waiting for approval (GET /api/library/pending). */
object Strategies {
    data class Reality(val status: String, val days: Int, val winRate: Double?, val cumReturn: Double?, val throttle: Boolean)
    data class S(val id: Int, val name: String, val ready: Boolean, val account: String, val allocation: Double?, val mode: String, val lastRun: String?, val lastSummary: String?, val reality: Reality)
    data class Order(val side: String, val qty: Double?, val ticker: String, val price: Double?)
    data class Pending(val id: Int, val name: String, val account: String, val orders: List<Order>)
    data class Book(val list: List<S>, val saved: Int?, val auto: Int?)

    val MODES = listOf("manual", "approve", "auto")
    fun modeLabel(m: String) = when (m) { "approve" -> "Approve"; "auto" -> "By itself"; else -> "By hand" }
    fun modeAbout(m: String) = when (m) {
        "approve" -> "On each rebalance day it prepares the orders and waits for you to approve them."
        "auto" -> "It places its own orders on each rebalance day, within your risk rules."
        else -> "It tells you what it would do; you place the orders yourself."
    }

    /** Reality Check in plain words: how live results compare with the backtest. Never a forecast. */
    fun reality(r: Reality): Pair<String, String> = when (r.status) {
        "healthy" -> "On track" to "Live results look like the backtest so far."
        "watch" -> "Watch" to "Live results are drifting from the backtest."
        "drifting" -> "Drifting" to "Live results differ clearly from the backtest." + if (r.throttle) " Its money is cut back." else ""
        else -> "Learning" to if (r.days > 0) "Collecting live results: ${r.days} trading day${if (r.days == 1) "" else "s"}." else "Collecting live results."
    }

    fun parse(o: JSONObject): Book {
        val list = o.optJSONArray("strategies")?.objects().orEmpty().map {
            val r = it.optJSONObject("reality") ?: JSONObject()
            S(
                it.optInt("id"), it.optString("name"), it.optBoolean("ready"), it.optString("account", "paper"), it.num("allocation"),
                it.optString("mode", "manual"), it.optString("lastRun").takeIf { s -> s.isNotBlank() && s != "null" },
                it.optJSONObject("lastResult")?.optString("summary")?.takeIf { s -> s.isNotBlank() },
                Reality(r.optString("status", "learning"), r.optInt("days"), r.num("winRate"), r.num("cumReturn"), r.optBoolean("throttle")),
            )
        }
        val lim = o.optJSONObject("limits")
        return Book(list, lim?.optInt("saved"), lim?.optInt("auto"))
    }

    fun pending(a: org.json.JSONArray): List<Pending> = a.objects().map { p ->
        Pending(p.optInt("id"), p.optString("name"), p.optString("account", "paper"),
            p.optJSONArray("orders")?.objects().orEmpty().map { Order(it.optString("side"), it.num("qty"), it.optString("ticker"), it.num("price")) })
    }

    fun orderLine(o: Order) = "${o.side.uppercase()} ${Fmt.qty(o.qty)} ${o.ticker}" + (o.price?.let { " · about ${Fmt.price(it)}" } ?: "")
}

private fun accountLabel(app: AppState, id: String) = if (id == "paper") "Paper" else app.accounts.firstOrNull { it.optString("id") == id }?.optString("name")?.take(20) ?: id
private fun isReal(app: AppState, id: String) = id != "paper" && app.accounts.firstOrNull { it.optString("id") == id }?.optBoolean("live") != false

@Composable
fun StrategiesScreen() {
    val app = LocalApp.current
    val open = web()
    val d = rememberLoaded("strategies", app.version) { Strategies.parse(Api.obj("/library")) }
    val p = rememberLoaded("pending", app.version) { runCatching { Strategies.pending(Api.arr("/library/pending")) }.getOrDefault(emptyList()) }
    val act = rememberAction()
    var askMode by remember { mutableStateOf<Pair<Strategies.S, String>?>(null) }
    var askApprove by remember { mutableStateOf<Strategies.Pending?>(null) }
    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = { d.refresh(); p.refresh() }, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { BackHeader("Strategies", { TextButton(onClick = { open("/app#/strategies?web=1") }) { Text("Builder") } }) { app.back() } }
            item { ActionResult(act, Modifier.padding(horizontal = 20.dp)) }
            val waiting = p.data.orEmpty()
            if (waiting.isNotEmpty()) item {
                Section("Waiting for your approval", "Approving places these orders now, at current prices. They expire at the close.", Modifier.padding(horizontal = 20.dp)) {
                    for (w in waiting) Column(Modifier.padding(vertical = 6.dp)) {
                        Text("${w.name} · ${accountLabel(app, w.account)}", style = MaterialTheme.typography.titleSmall)
                        for (o in w.orders) Text(Strategies.orderLine(o), style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted)
                        Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            GradientButton("Approve", Modifier.weight(1f), enabled = !act.busy) { askApprove = w }
                            SoftButton("Skip today", Modifier.weight(1f), enabled = !act.busy) {
                                act.run { Api.post("/library/${w.id}/approve", JSONObject().put("approve", false)); p.refresh(); d.refresh(); "Skipped for today." }
                            }
                        }
                    }
                }
            }
            val b = d.data
            when {
                b == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(5) } }
                b == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                b.list.isEmpty() -> item {
                    Empty(Icons.Outlined.AutoGraph, "No strategies yet", "Start from a design in the builder, choose your tickers, and test it on the paper account first.", "Open the builder") { open("/app#/strategies?web=1") }
                }
                else -> {
                    item {
                        val running = b.list.count { it.mode != "manual" }
                        Text(
                            "${b.list.size}${b.saved?.let { " of $it" } ?: ""} saved · $running${b.auto?.let { " of $it" } ?: ""} running or approve-each. Past and backtested results don't promise future ones.",
                            style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp),
                        )
                    }
                    items(b.list, key = { it.id }) { s ->
                        StrategyCard(s, accountLabel(app, s.account), app.hide, act.busy, onOpen = { open("/app#/strategy?id=${s.id}&web=1") }) { m -> askMode = s to m }
                    }
                }
            }
            item { Spacer(Modifier.padding(bottom = 24.dp)) }
        }
    }
    askMode?.let { (s, m) ->
        val real = isReal(app, s.account)
        AlertDialog(
            onDismissRequest = { askMode = null },
            title = { Text("${Strategies.modeLabel(m)}: ${s.name}") },
            text = { Text(Strategies.modeAbout(m) + " Account: ${accountLabel(app, s.account)}${if (real) " (real money)" else ""}.") },
            confirmButton = {
                TextButton(onClick = {
                    askMode = null
                    act.run { Api.call("PUT", "/library/${s.id}", JSONObject().put("mode", m)); d.refresh(); "${s.name}: ${Strategies.modeLabel(m).lowercase()}." }
                }) { Text("Change", color = if (real && m != "manual") Pal.live else MaterialTheme.colorScheme.primary) }
            },
            dismissButton = { TextButton(onClick = { askMode = null }) { Text("Cancel") } },
        )
    }
    askApprove?.let { w ->
        val real = isReal(app, w.account)
        AlertDialog(
            onDismissRequest = { askApprove = null },
            title = { Text("Place ${w.orders.size} order${if (w.orders.size == 1) "" else "s"}?") },
            text = { Text("${w.name} on ${accountLabel(app, w.account)}${if (real) ", with real money" else ""}. They go in now at current prices.") },
            confirmButton = {
                TextButton(onClick = {
                    askApprove = null
                    act.run { Api.post("/library/${w.id}/approve", JSONObject().put("approve", true)); app.version++; "Orders sent for ${w.name}." }
                }) { Text("Place orders", color = if (real) Pal.live else MaterialTheme.colorScheme.primary) }
            },
            dismissButton = { TextButton(onClick = { askApprove = null }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun StrategyCard(s: Strategies.S, account: String, hide: Boolean, busy: Boolean, onOpen: () -> Unit, onMode: (String) -> Unit) {
    val (word, why) = Strategies.reality(s.reality)
    val tone = when (s.reality.status) { "healthy" -> Pal.up; "watch" -> Color(0xFFF59E0B); "drifting" -> Pal.down; else -> Pal.muted }
    Glass(Modifier.padding(horizontal = 20.dp).fillMaxWidth(), padding = 16.dp, onClick = onOpen) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(s.name, style = MaterialTheme.typography.titleMedium, maxLines = 1)
                Text("$account${s.allocation?.let { " · ${it.toInt()}% of the account" } ?: ""}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
            }
            Tag(word, tone)
        }
        Text(why, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 8.dp))
        if (s.reality.days > 0 && !hide) Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            s.reality.cumReturn?.let { Text("Live ${Fmt.pct(it)}", style = MaterialTheme.typography.labelLarge.merge(Num), color = if (it >= 0) Pal.up else Pal.down) }
            s.reality.winRate?.let { Text("${it.toInt()}% up days", style = MaterialTheme.typography.labelLarge.merge(Num), color = Pal.muted) }
        }
        s.lastSummary?.let { Text("Last run${s.lastRun?.let { d -> " $d" } ?: ""}: $it", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 8.dp), maxLines = 2) }
        if (!s.ready) Banner("Choose every ticker in the builder before it can run.", Color(0xFFF59E0B), Modifier.padding(top = 8.dp))
        Spacer(Modifier.padding(top = 10.dp))
        Segmented(Strategies.MODES, s.mode, { Strategies.modeLabel(it) }) { m -> if (m != s.mode && !busy && (s.ready || m == "manual")) onMode(m) }
    }
}
