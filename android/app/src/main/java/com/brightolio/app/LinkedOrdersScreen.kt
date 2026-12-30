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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.util.Locale

/**
 * E-07 in the app: two linked orders on the practice account, the first to fill cancels the other (the website's
 * public/pages/linked.js, POST /api/paper/orders/pair). Fill in both, read them back, then place them. Practice money only.
 */
object Linked {
    val TYPES = listOf("limit" to "Limit", "stop" to "Stop", "stop_limit" to "Stop limit", "trailing_stop" to "Trailing stop")
    data class Plan(val id: String, val name: String, val hint: String, val legs: List<Triple<String, String, Double>>)
    val PLANS = listOf(
        Plan("exits", "Take a profit or stop a loss", "For shares you own: sell higher at your target, or lower at your stop.", listOf(Triple("sell", "limit", 5.0), Triple("sell", "stop", -3.0))),
        Plan("range", "Buy the breakout or sell the breakdown", "Buy if the price breaks above a level, or sell the shares you own if it breaks below one.", listOf(Triple("buy", "stop", 2.0), Triple("sell", "stop", -2.0))),
        Plan("entries", "Buy the dip or the breakout", "Buy lower if the price comes down to you, or higher if it breaks out first.", listOf(Triple("buy", "limit", -3.0), Triple("buy", "stop", 3.0))),
    )
    data class Leg(val side: String = "buy", val type: String = "limit", val qty: String = "", val stop: String = "", val limit: String = "", val trail: String = "5")
    fun hasStop(t: String) = t == "stop" || t == "stop_limit"
    fun hasLimit(t: String) = t.contains("limit")
    fun num(s: String) = s.trim().toDoubleOrNull()
    fun show(v: Double) = if (v == Math.floor(v) && v < 1e9) v.toLong().toString() else String.format(Locale.US, "%.6f", v).trimEnd('0').trimEnd('.')
    /** A plan's two orders around the price, with the shares owned on a sell. */
    fun fill(plan: Plan, price: Double?, held: Double, old: List<Leg>): List<Leg> = plan.legs.mapIndexed { i, (side, type, at) ->
        val v = price?.let { show(Brackets.tick(it * (1 + at / 100))) } ?: ""
        old[i].copy(side = side, type = type, stop = if (type.contains("stop")) v else "", limit = if (type.contains("limit")) v else "", qty = if (side == "sell" && held > 0) show(held) else old[i].qty)
    }
    /** What is wrong with the two orders before anything is sent, or null. */
    fun problem(symbol: String, legs: List<Leg>): String? {
        if (symbol.isBlank()) return "Enter a symbol"
        legs.forEachIndexed { i, l ->
            val n = i + 1
            if ((num(l.qty) ?: 0.0) <= 0) return "Enter the shares of order $n"
            if (hasStop(l.type) && (num(l.stop) ?: 0.0) <= 0) return "Enter the stop price of order $n"
            if (hasLimit(l.type) && (num(l.limit) ?: 0.0) <= 0) return "Enter the limit price of order $n"
            if (l.type == "trailing_stop" && (num(l.trail) ?: 0.0).let { it <= 0 || it >= 50 }) return "The trail of order $n is between 0 and 50%"
        }
        return null
    }
    fun body(symbol: String, day: Boolean, legs: List<Leg>) = JSONObject().put("symbol", symbol.trim().uppercase()).put("time_in_force", if (day) "day" else "gtc").apply {
        legs.forEachIndexed { i, l ->
            put(if (i == 0) "a" else "b", JSONObject().put("side", l.side).put("type", l.type).put("qty", Linked.num(l.qty))
                .put("limit_price", if (hasLimit(l.type)) Linked.num(l.limit) else JSONObject.NULL)
                .put("stop_price", if (hasStop(l.type)) Linked.num(l.stop) else JSONObject.NULL)
                .put("trail_percent", if (l.type == "trailing_stop") Linked.num(l.trail) else JSONObject.NULL))
        }
    }
    /** One order in words. */
    fun text(l: Leg): String {
        val m = { s: String -> Fmt.money(num(s) ?: 0.0) }
        return (if (l.side == "sell") "Sell " else "Buy ") + l.qty.trim() + " at " + when (l.type) {
            "limit" -> "${m(l.limit)} or better"
            "stop" -> "the market price once it reaches ${m(l.stop)}"
            "stop_limit" -> "${m(l.limit)} or better once it reaches ${m(l.stop)}"
            else -> "the market price once it turns ${l.trail.trim()}% from its best"
        }
    }
}

@Composable
fun LinkedOrdersScreen(start: String? = null) {
    val app = LocalApp.current
    var symbol by rememberSaveable { mutableStateOf(SymLinks.clean(start)) }
    var looked by rememberSaveable { mutableStateOf(SymLinks.clean(start)) }
    var planId by rememberSaveable { mutableStateOf("exits") }
    var day by rememberSaveable { mutableStateOf(false) }
    var legs by remember { mutableStateOf(listOf(Linked.Leg(), Linked.Leg())) }
    var review by rememberSaveable { mutableStateOf(false) }
    var placed by rememberSaveable { mutableStateOf(false) }
    val act = rememberAction()
    val plan = Linked.PLANS.first { it.id == planId }
    val quote = rememberLoaded("pairquote", looked) { if (looked.isBlank()) null else Repo.quote(looked, "paper") }
    val price = quote.data?.optDouble("price")?.takeIf { it > 0 }
    val held = quote.data?.optJSONObject("holding")?.optDouble("available")?.takeIf { it > 0 } ?: 0.0
    LaunchedEffect(planId, price, held) { if (!review) legs = Linked.fill(plan, price, held, legs) }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Two linked orders") { app.back() }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = 20.dp)) {
            Banner("Practice money. Both orders wait for their price; when one fills, the other is cancelled.", MaterialTheme.colorScheme.primary)
            when {
                placed -> Glass(Modifier.padding(vertical = 12.dp).fillMaxWidth()) {
                    Text("Both orders are placed", style = MaterialTheme.typography.titleMedium)
                    Text("You find them under Activity → Orders on the practice account. Cancelling one cancels both.", color = Pal.muted, modifier = Modifier.padding(vertical = 6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        GradientButton("See my orders", Modifier.weight(1f)) { app.stack.clear(); app.tab = Tab.Activity }
                        SoftButton("Another pair", Modifier.weight(1f)) { placed = false; review = false }
                    }
                }
                review -> Glass(Modifier.padding(vertical = 12.dp).fillMaxWidth()) {
                    Text(symbol.trim().uppercase(), style = MaterialTheme.typography.titleMedium)
                    legs.forEachIndexed { i, l -> Text("${i + 1}. ${Linked.text(l)}", modifier = Modifier.padding(top = 6.dp)) }
                    Text((if (day) "Both end at today's close." else "Both wait up to 90 days.") + " The first to fill cancels the other, and cancelling one cancels both. A stop can fill at a worse price than its level when the price jumps.",
                        style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(vertical = 8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SoftButton("Back", Modifier.weight(1f), enabled = !act.busy) { review = false }
                        GradientButton("Place both orders", Modifier.weight(1f), busy = act.busy) {
                            act.run { Api.post("/paper/orders/pair", Linked.body(symbol, day, legs)); placed = true; null }
                        }
                    }
                    ActionResult(act)
                }
                else -> {
                    Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Input(symbol, { symbol = it.uppercase().filter { c -> c.isLetterOrDigit() || c == '.' || c == '/' }.take(15) }, "Symbol", Modifier.weight(1f))
                        SoftButton("Look up", Modifier.padding(top = 8.dp), enabled = symbol.isNotBlank()) { looked = symbol.trim() }
                    }
                    Text("What for", style = MaterialTheme.typography.labelLarge, color = Pal.muted, modifier = Modifier.padding(top = 10.dp))
                    for (p in Linked.PLANS) Pill(p.name, p.id == planId, Modifier.padding(top = 6.dp)) { planId = p.id }
                    Text(plan.hint + (if (price != null) " $looked is at ${Fmt.money(price)}" + (if (held > 0) "; you own ${Linked.show(held)} free to sell." else ".") else ""),
                        style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(vertical = 8.dp))
                    Segmented(listOf(false, true), day, { if (it) "Today only" else "Until cancelled" }) { day = it }
                    legs.forEachIndexed { i, l ->
                        Section("Order ${i + 1}", modifier = Modifier.padding(top = 10.dp)) {
                            fun set(x: Linked.Leg) { legs = legs.toMutableList().also { it[i] = x } }
                            Segmented(listOf("buy", "sell"), l.side, { if (it == "buy") "Buy" else "Sell" }) { set(l.copy(side = it)) }
                            Row(Modifier.padding(top = 6.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                for ((t, name) in Linked.TYPES) Pill(name, l.type == t) { set(l.copy(type = t)) }
                            }
                            Input(l.qty, { set(l.copy(qty = it.filter { c -> c.isDigit() || c == '.' }.take(12))) }, "Shares", Modifier.padding(top = 6.dp), number = true)
                            if (Linked.hasStop(l.type)) Input(l.stop, { set(l.copy(stop = it.filter { c -> c.isDigit() || c == '.' }.take(12))) }, "Stop price", Modifier.padding(top = 6.dp), number = true)
                            if (Linked.hasLimit(l.type)) Input(l.limit, { set(l.copy(limit = it.filter { c -> c.isDigit() || c == '.' }.take(12))) }, "Limit price", Modifier.padding(top = 6.dp), number = true)
                            if (l.type == "trailing_stop") Input(l.trail, { set(l.copy(trail = it.filter { c -> c.isDigit() || c == '.' }.take(5))) }, "Trail %", Modifier.padding(top = 6.dp), number = true)
                        }
                    }
                    val bad = Linked.problem(symbol, legs)
                    if (bad != null) Text(bad, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 8.dp))
                    GradientButton("Review both orders", Modifier.padding(vertical = 10.dp).fillMaxWidth(), enabled = bad == null) { act.error = null; review = true }
                }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}
