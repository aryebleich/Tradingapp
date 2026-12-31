package com.brightolio.app

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.round

/**
 * E-12 in the app: a limit order that walks, on the practice account (the website's public/walk-core.js and
 * pages/walk.js, POST /api/paper/orders/walk). It starts in the middle of the bid and the ask and moves toward the other
 * side in small steps until it fills, never past the member's worst price. The server moves it; the app only places it.
 */
object Walk {
    val WAITS = listOf(5, 10, 15, 30, 60, 120)
    const val MAX_STEPS = 200
    data class Quote(val bid: Double, val ask: Double)
    data class Plan(val start: Double, val step: Double, val secs: Int, val worst: Double, val steps: Int) { val seconds get() = steps * secs }
    class Bad(m: String) : Exception(m)
    fun tickOf(price: Double, symbol: String): Double? = if (symbol.contains('/')) null else if (price >= 1) 0.01 else 0.0001
    fun toTick(price: Double, symbol: String, dir: Int = 0): Double? {
        if (!(price > 0)) return null
        val t = tickOf(price, symbol) ?: return String.format(java.util.Locale.US, "%.8g", price).toDouble()
        val n = price / t; val r = if (dir < 0) floor(n + 1e-7) else if (dir > 0) ceil(n - 1e-7) else round(n)
        return String.format(java.util.Locale.US, if (t == 0.01) "%.2f" else "%.4f", r * t).toDouble()
    }
    private fun stepOf(v: Double, start: Double, symbol: String): Double? {
        if (!(v > 0)) return null; val t = tickOf(start, symbol)
        return if (t != null) String.format(java.util.Locale.US, "%.4f", round(v / t) * t).toDouble().takeIf { it > 0 } else String.format(java.util.Locale.US, "%.8g", v).toDouble()
    }
    fun usable(q: Quote?) = q != null && q.bid > 0 && q.ask >= q.bid
    /** Where the order starts: the middle, rounded to the side that costs the member less. */
    fun startOf(side: String, q: Quote?, symbol: String) = if (usable(q)) toTick((q!!.bid + q.ask) / 2, symbol, if (side == "sell") 1 else -1) else null
    /** Ready-made step and worst price from the spread: about ten steps to the other side. */
    fun suggest(side: String, q: Quote?, symbol: String): Triple<Double, Double, Int>? {
        val start = startOf(side, q, symbol) ?: return null; val t = tickOf(start, symbol) ?: (start * 1e-5); val half = maxOf(t, (q!!.ask - q.bid) / 2)
        val step = stepOf(maxOf(t, half / 10), start, symbol) ?: return null
        val worst = toTick(if (side == "sell") maxOf(t, q.bid) else q.ask, symbol, if (side == "sell") -1 else 1) ?: return null
        return Triple(step, worst, 10)
    }
    /** Checks the member's choices, as the server does. Throws a plain sentence. */
    fun plan(side: String, step: Double?, secs: Int, worst: Double?, symbol: String, q: Quote?): Plan {
        val start = startOf(side, q, symbol) ?: throw Bad("There is no live bid and ask for this symbol right now, so there is no middle to start from. Use a limit order.")
        val t = tickOf(start, symbol); val st = step?.let { stepOf(it, start, symbol) }; val w = worst?.let { toTick(it, symbol) }
        if (step == null || step <= 0 || st == null) throw Bad("Enter a step" + (if (t != null) " of \$${if (t == 0.01) "0.01" else "0.0001"} or more" else ""))
        if (worst == null || worst <= 0 || w == null) throw Bad("Enter the worst price you accept")
        if (secs !in WAITS) throw Bad("Pick how long it waits between steps")
        if (if (side == "sell") w > start else w < start) throw Bad("The worst price must be at or ${if (side == "sell") "below" else "above"} the middle ($start)")
        val steps = ceil(abs(w - start) / st - 1e-9).toInt()
        if (steps > MAX_STEPS) throw Bad("That is $steps steps. Use a larger step or a closer worst price (up to $MAX_STEPS steps).")
        return Plan(start, st, secs, w, steps)
    }
    fun lasts(s: Int) = if (s < 90) "$s seconds" else "about ${Math.round(s / 60.0)} minutes"
    fun wait(s: Int) = if (s < 60) "$s seconds" else if (s == 60) "1 minute" else "${s / 60} minutes"
    fun show(v: Double) = if (v == floor(v) && v < 1e9) v.toLong().toString() else java.math.BigDecimal(v).stripTrailingZeros().toPlainString().let { if (it.length > 12) String.format(java.util.Locale.US, "%.6f", v).trimEnd('0') else it }
    fun body(symbol: String, side: String, qty: Double, p: Plan) = JSONObject().put("symbol", symbol.trim().uppercase()).put("side", side).put("qty", qty).put("step", p.step).put("secs", p.secs).put("worst", p.worst)
}

@Composable
fun WalkOrderScreen(start: String? = null) {
    val app = LocalApp.current
    var symbol by rememberSaveable { mutableStateOf(SymLinks.clean(start)) }
    var looked by rememberSaveable { mutableStateOf(SymLinks.clean(start)) }
    var side by rememberSaveable { mutableStateOf("buy") }
    var qty by rememberSaveable { mutableStateOf("") }
    var step by rememberSaveable { mutableStateOf("") }
    var worst by rememberSaveable { mutableStateOf("") }
    var secs by rememberSaveable { mutableStateOf(10) }
    var problem by rememberSaveable { mutableStateOf<String?>(null) }
    var review by rememberSaveable { mutableStateOf(false) }
    var placed by rememberSaveable { mutableStateOf(false) }
    val act = rememberAction()
    val quote = rememberLoaded("walkquote", looked, everyMs = 10_000) { if (looked.isBlank()) null else Repo.quote(looked, "paper", side) }
    val qd = quote.data
    val q = qd?.let { Walk.Quote(it.optDouble("bid"), it.optDouble("ask")) }?.takeIf { Walk.usable(it) }
    val held = qd?.optJSONObject("holding")?.optDouble("available")?.takeIf { it > 0 } ?: 0.0
    LaunchedEffect(looked, side, q != null) {
        if (review) return@LaunchedEffect
        Walk.suggest(side, q, looked)?.let { (s, w, t) -> step = Walk.show(s); worst = Walk.show(w); secs = t }
        if (side == "sell" && held > 0 && qty.isBlank()) qty = Walk.show(held)
    }
    val plan = runCatching { Walk.plan(side, step.toDoubleOrNull(), secs, worst.toDoubleOrNull(), looked, q) }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Walk a limit order") { app.back() }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = 20.dp)) {
            Banner("Practice money, today only. It starts in the middle of the bid and the ask and moves toward the other side until it fills, never past your worst price.", MaterialTheme.colorScheme.primary)
            val p = plan.getOrNull()
            when {
                placed -> Glass(Modifier.padding(vertical = 12.dp).fillMaxWidth()) {
                    Text("The order is walking", style = MaterialTheme.typography.titleMedium)
                    Text("You see each move under Activity → Orders on the practice account. Changing its price yourself stops the walk; cancelling it ends it.", color = Pal.muted, modifier = Modifier.padding(vertical = 6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        GradientButton("See my orders", Modifier.weight(1f)) { app.stack.clear(); app.tab = Tab.Activity }
                        SoftButton("Another order", Modifier.weight(1f)) { placed = false; review = false }
                    }
                }
                review && p != null -> Glass(Modifier.padding(vertical = 12.dp).fillMaxWidth()) {
                    Text(looked, style = MaterialTheme.typography.titleMedium)
                    Text("${if (side == "sell") "Sell" else "Buy"} ${qty.trim()}, starting near ${Fmt.money(p.start)}", modifier = Modifier.padding(top = 6.dp))
                    Text(if (p.steps > 0) "Moves ${Fmt.money(p.step)} every ${Walk.wait(p.secs)}, up to ${p.steps} step${if (p.steps == 1) "" else "s"} (${Walk.lasts(p.seconds)})" else "Starts at your worst price and waits there", modifier = Modifier.padding(top = 4.dp))
                    Text("Never ${if (side == "sell") "below" else "above"} ${Fmt.money(p.worst)}, then it waits there until the close.", modifier = Modifier.padding(top = 4.dp))
                    Text("The middle is read again when it is placed, so the start can differ a little. Regular market hours only for stocks.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(vertical = 8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SoftButton("Back", Modifier.weight(1f), enabled = !act.busy) { review = false }
                        GradientButton("Place the order", Modifier.weight(1f), busy = act.busy) {
                            act.run { Api.post("/paper/orders/walk", Walk.body(looked, side, qty.toDouble(), p)); placed = true; app.version++; null }
                        }
                    }
                    ActionResult(act)
                }
                else -> {
                    Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Input(symbol, { symbol = it.uppercase().filter { c -> c.isLetterOrDigit() || c == '.' || c == '/' }.take(15) }, "Symbol", Modifier.weight(1f))
                        SoftButton("Look up", Modifier.padding(top = 8.dp), enabled = symbol.isNotBlank()) { looked = symbol.trim() }
                    }
                    Text(when {
                        looked.isBlank() -> "Enter a symbol to read its bid and ask."
                        qd == null && quote.error == null -> "Reading the bid and ask…"
                        quote.error != null -> quote.error ?: ""
                        q == null -> "$looked has no live bid and ask right now. A walking order needs both."
                        else -> "$looked: bid ${Fmt.money(q.bid)}, ask ${Fmt.money(q.ask)}." + (if (held > 0) " You own ${Walk.show(held)} free to sell." else "")
                    }, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(vertical = 8.dp))
                    Segmented(listOf("buy", "sell"), side, { if (it == "buy") "Buy" else "Sell" }) { side = it }
                    Input(qty, { qty = it.filter { c -> c.isDigit() || c == '.' }.take(12) }, "Shares", Modifier.padding(top = 8.dp), number = true)
                    Section("How it moves", modifier = Modifier.padding(top = 10.dp)) {
                        Input(step, { step = it.filter { c -> c.isDigit() || c == '.' }.take(12) }, "Step \$", number = true)
                        Text("Every", style = MaterialTheme.typography.labelLarge, color = Pal.muted, modifier = Modifier.padding(top = 8.dp))
                        Row(Modifier.horizontalScroll(rememberScrollState()).padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            for (s in Walk.WAITS) Pill(Walk.wait(s), s == secs) { secs = s }
                        }
                        Input(worst, { worst = it.filter { c -> c.isDigit() || c == '.' }.take(12) }, "Worst price you accept", Modifier.padding(top = 8.dp), number = true)
                    }
                    problem?.let { Text(it, color = Pal.down, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 8.dp)) }
                    GradientButton("Review the order", Modifier.padding(vertical = 10.dp).fillMaxWidth(), enabled = looked.isNotBlank()) {
                        problem = when {
                            (qty.toDoubleOrNull() ?: 0.0) <= 0 -> "Enter the shares"
                            plan.isFailure -> plan.exceptionOrNull()?.message
                            else -> null
                        }
                        if (problem == null) { act.error = null; review = true }
                    }
                }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}
