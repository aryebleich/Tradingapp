package com.brightolio.app

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import kotlin.math.floor
import kotlin.math.round

/**
 * PRO-12 in the app: the website's saved orders (public/orderprefs.js, GET/PUT /api/prefs/orders, `presets`). A saved
 * order keeps how much and what kind, never a price. A buy can keep its stop and target as percentages (always both), and
 * then its size as a percent of the account at risk (E-18, X-10); a limit can walk (practice account). The rules match
 * cleanPreset on the server, so the app never saves an order with less protection than was asked for.
 */
object SavedOrders {
    const val MAX = 12
    val TYPES = listOf("market", "limit", "stop", "stop_limit", "trailing_stop")
    data class Preset(val name: String, val side: String, val type: String, val qty: Double?, val notional: Double?, val trail: Double?, val gtc: Boolean,
                      val stopPct: Double?, val targetPct: Double?, val riskPct: Double?, val walk: Boolean)
    /** What a saved order puts in the ticket. [note] says why it couldn't, or what to check. */
    data class Fill(val side: String, val type: String, val dollars: Boolean, val amount: String, val trail: String, val gtc: Boolean, val bracket: Boolean, val tp: String, val sl: String, val walk: Boolean, val note: String?)

    private fun JSONObject.d(k: String) = if (has(k) && !isNull(k)) optDouble(k).takeIf { !it.isNaN() && it > 0 } else null
    private fun r2(v: Double) = round(v * 100) / 100
    fun parse(value: JSONObject?): List<Preset> = value?.optJSONArray("presets")?.objects().orEmpty().mapNotNull {
        val name = it.optString("name").trim(); val type = it.optString("type")
        if (name.isEmpty() || type !in TYPES) null
        else Preset(name, if (it.optString("side") == "sell") "sell" else "buy", type, it.d("qty"), it.d("notional"), it.d("trail"), it.optString("tif") == "gtc",
            it.d("stopPct"), it.d("targetPct"), it.d("riskPct"), it.optBoolean("walk"))
    }.take(MAX)

    private fun n(v: Double) = if (v % 1.0 == 0.0) String.format(Locale.US, "%,d", v.toLong()) else String.format(Locale.US, "%,.4f", v).trimEnd('0').trimEnd('.')
    private fun s(v: Double) = if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()
    /** The order in words, as the website says it. */
    fun text(p: Preset) = (if (p.side == "sell") "Sell " else "Buy ") +
        (p.riskPct?.let { "with ${s(it)}% of the account at risk" } ?: p.qty?.let { "${n(it)} ${if (it == 1.0) "share" else "shares"}" } ?: "$" + n(p.notional ?: 0.0)) +
        " · " + (if (p.walk) "limit that walks" else p.type.replace('_', ' ')) + (p.trail?.let { " ${s(it)}%" } ?: "") +
        (if (p.stopPct != null) " · stop ${s(p.stopPct)}%, target ${s(p.targetPct ?: 0.0)}%" else "") + if (p.gtc) " · until cancelled" else ""

    /** Puts [p] in the ticket at [price]. [types]: the account's order types; [brackets]: whether it takes a stop and target. */
    fun apply(p: Preset, price: Double?, equity: Double, types: List<String>, brackets: Boolean, cash: Double? = null): Fill {
        fun no(why: String) = Fill(p.side, "market", true, "", "", false, false, "", "", false, why)
        if (p.type !in types) return no("This account doesn't take ${p.type.replace('_', ' ')} orders.")
        val exits = p.stopPct != null && p.targetPct != null
        if (exits && !brackets) return no("This account can't add a stop and a target, so \"${p.name}\" isn't used here.")
        var amount = p.qty?.let { s(it) } ?: p.notional?.let { s(it) } ?: ""
        var tp = ""; var sl = ""; var note: String? = null
        if (exits) {
            if (price == null || price <= 0) return no("Waiting for a price.")
            val stop = Brackets.tick(price * (1 - p.stopPct!! / 100)); val target = Brackets.tick(price * (1 + p.targetPct!! / 100))
            tp = String.format(Locale.US, "%.2f", target); sl = String.format(Locale.US, "%.2f", stop)
            if (p.riskPct != null) {
                if (equity <= 0) return no("Waiting for the account's value.")
                var q = floor(equity * p.riskPct / 100 / (price - stop) + 1e-9).toLong()
                if (q < 1) return no("At ${s(p.riskPct)}% of the account at risk, not even one share fits.")
                val most = cash?.let { floor(it / price + 1e-9).toLong() }
                val capped = most != null && q > most
                if (capped) q = most!!
                if (q < 1) return no("Not enough cash for one share.")
                amount = q.toString(); note = "$q shares: about ${Fmt.money(q * (price - stop))} at risk if the stop is hit." + if (capped) " Limited to the cash you have." else ""
            }
        }
        if (p.walk) note = "This limit walks its price on the practice account: the next screen starts it."
        return Fill(p.side, p.type, p.type == "market" && p.qty == null && p.notional != null && !exits, amount, p.trail?.let { s(it) } ?: "", p.gtc, exits, tp, sl, p.walk, note)
    }

    /** The ticket as a saved order, or why it can't be saved. [riskPct] and [walk] are the optional extras. */
    fun fromTicket(name: String, side: String, type: String, dollars: Boolean, amount: Double, trail: Double?, gtc: Boolean, bracket: Boolean, entry: Double?, tp: Double?, sl: Double?, riskPct: Double?, walk: Boolean): Pair<JSONObject?, String?> {
        val nm = name.replace(Regex("[<>]"), "").trim().take(24)
        if (nm.isEmpty()) return null to "Give it a name."
        if (type !in TYPES) return null to "This order type can't be saved."
        if (type == "trailing_stop" && (trail == null || trail <= 0 || trail > 50)) return null to "Enter the trail, up to 50%."
        val o = JSONObject().put("name", nm).put("side", if (side == "sell") "sell" else "buy").put("type", type)
        val exits = bracket && side != "sell" && (type == "market" || type == "limit") && !walk
        if (bracket && !exits) return null to "Only a buy with a market or limit price keeps its stop and target."
        if (exits) {
            if (entry == null || entry <= 0 || tp == null || sl == null || !(sl < entry && tp > entry)) return null to "Enter a target above and a stop below the price."
            val stopPct = r2((entry - sl) / entry * 100); val targetPct = r2((tp - entry) / entry * 100)
            if (stopPct !in 0.1..50.0 || targetPct !in 0.1..500.0) return null to "The stop must be 0.1% to 50% away, the target 0.1% to 500%."
            o.put("stopPct", stopPct).put("targetPct", targetPct)
            if (riskPct != null) { if (riskPct !in 0.05..10.0) return null to "Risk is 0.05% to 10% of the account."; o.put("riskPct", r2(riskPct)) }
            else { if (amount <= 0 || amount % 1.0 != 0.0) return null to "Enter a whole number of shares, or a risk percent."; o.put("qty", amount) }
        } else {
            if (amount <= 0) return null to "Enter how many shares or dollars first."
            if (dollars && type == "market") o.put("notional", amount) else o.put("qty", amount)
        }
        if (walk && type == "limit") o.put("walk", true)
        if (type == "trailing_stop") o.put("trail", trail)
        if (type != "market" || exits) o.put("tif", if (gtc) "gtc" else "day")
        return o to null
    }
    /** The whole setting with [p] added (replacing one of the same name), or why not. */
    fun withPreset(value: JSONObject, p: JSONObject): Pair<JSONObject?, String?> {
        val rest = value.optJSONArray("presets")?.objects().orEmpty().filter { !it.optString("name").equals(p.optString("name"), ignoreCase = true) }
        if (rest.size >= MAX) return null to "You have $MAX saved orders. Remove one first."
        return JSONObject(value.toString()).put("presets", JSONArray(rest + p)) to null
    }
    fun without(value: JSONObject, name: String) = JSONObject(value.toString()).put("presets", JSONArray(value.optJSONArray("presets")?.objects().orEmpty().filter { it.optString("name") != name }))
}

/**
 * The ticket's row of saved orders, with Save and Manage. [draft] builds the saved order from the ticket (or says why not).
 */
@Composable
fun SavedOrdersRow(version: Int, canWalk: Boolean, exitsNow: Boolean, onUse: (SavedOrders.Preset) -> String?,
                   draft: (name: String, riskPct: Double?, walk: Boolean) -> Pair<JSONObject?, String?>, walkable: Boolean) {
    val scope = rememberCoroutineScope()
    val prefs = rememberLoaded("orderprefs", version) { Api.obj("/prefs/orders").optJSONObject("value") ?: JSONObject() }
    var saving by remember { mutableStateOf(false) }
    var managing by remember { mutableStateOf(false) }
    var msg by remember { mutableStateOf<String?>(null) }
    val list = SavedOrders.parse(prefs.data)
    Column(Modifier.padding(top = 10.dp)) {
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (p in list) Pill(p.name, false) { msg = onUse(p) }
            Pill("＋ Save this order", false) { msg = null; saving = true }
            if (list.isNotEmpty()) Pill("Manage", false) { managing = true }
        }
        msg?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 4.dp)) }
    }
    if (saving) {
        var name by remember { mutableStateOf("") }
        var risk by remember { mutableStateOf("") }
        var walk by remember { mutableStateOf(false) }
        var err by remember { mutableStateOf<String?>(null) }
        var busy by remember { mutableStateOf(false) }
        AlertDialog(onDismissRequest = { if (!busy) saving = false }, title = { Text("Save this order") },
            text = {
                Column {
                    Input(name, { name = it.take(24) }, "Name", hint = "Small buy")
                    if (exitsNow) Input(risk, { risk = it.filter { c -> c.isDigit() || c == '.' }.take(5) }, "Size by risk, % of the account (optional)", Modifier.padding(top = 8.dp), number = true, hint = "1")
                    if (walkable && canWalk) Row(Modifier.padding(top = 8.dp)) { Pill(if (walk) "Walks the price: on" else "Walk the price (practice account)", walk) { walk = !walk } }
                    Text("Works for any symbol. The price isn't kept: a saved price would be wrong the next day." + if (exitsNow) " The stop and target are kept as percentages of the price." else "",
                        style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 8.dp))
                    err?.let { Text(it, color = Pal.down, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp)) }
                }
            },
            confirmButton = {
                TextButton(enabled = !busy, onClick = {
                    val (p, why) = draft(name, risk.toDoubleOrNull(), walk)
                    if (p == null) { err = why; return@TextButton }
                    val (v, full) = SavedOrders.withPreset(prefs.data ?: JSONObject(), p)
                    if (v == null) { err = full; return@TextButton }
                    busy = true
                    scope.launch {
                        try { Api.call("PUT", "/prefs/orders", JSONObject().put("value", v)); prefs.refresh(); saving = false; msg = "Saved \"${p.optString("name")}\"." }
                        catch (e: ApiException) { err = e.message } finally { busy = false }
                    }
                }) { Text("Save") }
            },
            dismissButton = { TextButton(enabled = !busy, onClick = { saving = false }) { Text("Cancel") } })
    }
    if (managing) AlertDialog(onDismissRequest = { managing = false }, title = { Text("Saved orders") },
        text = {
            Column {
                for (p in list) Row(Modifier.padding(vertical = 4.dp)) {
                    Column(Modifier.weight(1f)) { Text(p.name, style = MaterialTheme.typography.bodyMedium); Text(SavedOrders.text(p), style = MaterialTheme.typography.bodySmall, color = Pal.muted) }
                    TextButton({ scope.launch { try { Api.call("PUT", "/prefs/orders", JSONObject().put("value", SavedOrders.without(prefs.data ?: JSONObject(), p.name))); prefs.refresh() } catch (e: ApiException) { msg = e.message } } }) { Text("Remove", color = Pal.down) }
                }
            }
        }, confirmButton = { TextButton({ managing = false }) { Text("Done") } })
}
