@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.Locale
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.min

/**
 * The planning tools' arithmetic, the same as the website's (src/tradetools/math.js), so the app answers
 * as you type and works offline. Nothing here places an order.
 */
object Plan {
    data class Size(
        val shares: Double, val riskBudget: Double, val riskPerShare: Double, val byRisk: Double, val byCap: Double,
        val value: Double, val valuePct: Double, val risk: Double, val riskPct: Double, val limitedBy: String,
    )
    data class Target(val target: Double, val reward: Double, val r: Double, val breakeven: Double, val expectancy: Double?)
    data class RR(val risk: Double, val targets: List<Target>)

    /** An error to show under the form, or null. */
    class Problem(msg: String) : Exception(msg)

    private fun need(v: Double?, what: String): Double = v?.takeIf { it > 0 && it.isFinite() } ?: throw Problem("Enter the $what")

    private fun checkStop(long: Boolean, entry: Double, stop: Double) {
        if (long && stop >= entry) throw Problem("For a long trade the stop must be below the entry")
        if (!long && stop <= entry) throw Problem("For a short trade the stop must be above the entry")
    }

    fun size(long: Boolean, equity: Double?, riskPct: Double?, entry: Double?, stop: Double?, maxPositionPct: Double? = 100.0, lot: Double? = 1.0): Size {
        val eq = need(equity, "account size"); val rp = need(riskPct, "risk per trade").also { if (it > 100) throw Problem("Risk per trade is at most 100%") }
        val e = need(entry, "entry price"); val s = need(stop, "stop price")
        val cap = (maxPositionPct ?: 100.0).coerceIn(0.0001, 100.0); val l = (lot ?: 1.0).takeIf { it > 0 } ?: 1.0
        checkStop(long, e, s)
        val rps = abs(e - s); val budget = eq * rp / 100
        fun lots(x: Double) = floor(x / l + 1e-9) * l
        val byRisk = lots(budget / rps); val byCap = lots(eq * cap / 100 / e)
        val shares = min(byRisk, byCap)
        return Size(shares, budget, rps, byRisk, byCap, shares * e, shares * e / eq * 100, shares * rps, shares * rps / eq * 100,
            if (byRisk <= byCap) "the risk you chose" else "the largest position")
    }

    fun rr(long: Boolean, entry: Double?, stop: Double?, targets: List<Double?>, cost: Double? = null, winRatePct: Double? = null): RR {
        val e = need(entry, "entry price"); val s = need(stop, "stop price")
        checkStop(long, e, s)
        val ts = targets.filterNotNull().filter { it > 0 }
        if (ts.isEmpty()) throw Problem("Add at least one target price")
        val c = cost ?: 0.0; val w = winRatePct?.let { it.coerceIn(0.0, 100.0) / 100 }
        val risk = abs(e - s) + c
        return RR(risk, ts.mapIndexed { i, t ->
            val gross = if (long) t - e else e - t
            if (gross <= 0) throw Problem("Target ${i + 1} must be ${if (long) "above" else "below"} the entry")
            val reward = gross - c; val r = reward / risk
            Target(t, reward, r, 100 / (1 + r), w?.let { it * r - (1 - it) })
        })
    }

    /** The smallest reward-to-risk this tool asks for before calling a trade's math sound. */
    const val MIN_R = 2.0

    /**
     * Volatility drag of a daily-reset leveraged fund when its index ends where it started: about
     * 1 - e^(-(L^2 - L) / 2 x sigma^2 x days / 252), with sigma the index's yearly volatility.
     */
    fun decayPct(leverage: Double, yearlyVolPct: Double, days: Int): Double {
        val s2 = (yearlyVolPct / 100) * (yearlyVolPct / 100)
        return (1 - exp(-(leverage * leverage - leverage) / 2 * s2 * days / 252)) * 100
    }

    fun n(s: String): Double? = s.replace(",", "").trim().toDoubleOrNull()
    fun f(v: Double, d: Int = 2): String = String.format(Locale.US, "%,.${d}f", v)
}

private enum class ToolTab(val label: String) { Size("Size"), RR("Reward : risk"), Decay("Decay") }

/** Planning tools: position size, risk / reward with the 2R check, and leveraged-ETF decay. */
@Composable
fun TradeToolsScreen() {
    val app = LocalApp.current
    var tab by rememberSaveable { mutableStateOf(ToolTab.Size) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
        BackHeader("Trade tools") { app.back() }
        Segmented(ToolTab.entries, tab, { it.label }, Modifier.padding(horizontal = 20.dp)) { tab = it }
        Spacer(Modifier.height(12.dp))
        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            when (tab) {
                ToolTab.Size -> SizeTool()
                ToolTab.RR -> RRTool()
                ToolTab.Decay -> DecayTool()
            }
            Text("For planning and education only. Not investment advice and not an order: nothing is sent to your broker.",
                style = MaterialTheme.typography.bodySmall, color = Pal.faint)
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun Direction(long: Boolean, onChange: (Boolean) -> Unit) =
    Segmented(listOf(true, false), long, { if (it) "Long (buy first)" else "Short (sell first)" }) { onChange(it) }

@Composable
private fun Result(title: String, rows: List<Pair<String, String>>, big: String? = null, note: String? = null) {
    Glass(Modifier.fillMaxWidth()) {
        Text(title, style = MaterialTheme.typography.labelLarge, color = Pal.muted)
        if (big != null) Text(big, style = numStyle(34.sp, FontWeight.Bold))
        Spacer(Modifier.height(8.dp))
        for ((k, v) in rows) Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
            Text(k, style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.weight(1f))
            Text(v, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
        }
        if (note != null) Text(note, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 8.dp))
    }
}

@Composable
private fun SizeTool() {
    var long by rememberSaveable { mutableStateOf(true) }
    var equity by rememberSaveable { mutableStateOf("") }
    var risk by rememberSaveable { mutableStateOf("1") }
    var entry by rememberSaveable { mutableStateOf("") }
    var stop by rememberSaveable { mutableStateOf("") }
    var cap by rememberSaveable { mutableStateOf("100") }
    Section("Position size", "How many shares keep a loss at your stop within the share of the account you choose to risk.") {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Direction(long) { long = it }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Input(equity, { equity = it }, "Account $", Modifier.weight(1f), number = true)
                Input(risk, { risk = it }, "Risk per trade %", Modifier.weight(1f), number = true)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Input(entry, { entry = it }, "Entry price", Modifier.weight(1f), number = true)
                Input(stop, { stop = it }, "Stop price", Modifier.weight(1f), number = true)
            }
            Input(cap, { cap = it }, "Largest position (% of account)", number = true)
        }
    }
    if (equity.isBlank() || entry.isBlank() || stop.isBlank()) return
    val r = runCatching { Plan.size(long, Plan.n(equity), Plan.n(risk), Plan.n(entry), Plan.n(stop), Plan.n(cap), 1.0) }
    r.exceptionOrNull()?.let { Banner(it.message, Pal.down); return }
    val s = r.getOrThrow()
    Result(
        "Shares to ${if (long) "buy" else "sell short"}", listOf(
            "Amount you chose to risk" to "$" + Plan.f(s.riskBudget),
            "Risk per share" to "$" + Plan.f(s.riskPerShare),
            "Position value" to "$" + Plan.f(s.value) + " (" + Plan.f(s.valuePct, 1) + "%)",
            "Loss if the stop is hit" to "$" + Plan.f(s.risk) + " (" + Plan.f(s.riskPct, 2) + "%)",
        ), Plan.f(s.shares, 0),
        "Limited by ${s.limitedBy}. A stop is not guaranteed to fill at its price; gaps and fast markets can make the loss larger.",
    )
}

@Composable
private fun RRTool() {
    var long by rememberSaveable { mutableStateOf(true) }
    var entry by rememberSaveable { mutableStateOf("") }
    var stop by rememberSaveable { mutableStateOf("") }
    var t1 by rememberSaveable { mutableStateOf("") }
    var t2 by rememberSaveable { mutableStateOf("") }
    var cost by rememberSaveable { mutableStateOf("") }
    var win by rememberSaveable { mutableStateOf("") }
    Section("Risk / reward", "What you could lose at the stop against what you could gain at each target, and the win rate you need to break even.") {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Direction(long) { long = it }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Input(entry, { entry = it }, "Entry price", Modifier.weight(1f), number = true)
                Input(stop, { stop = it }, "Stop price", Modifier.weight(1f), number = true)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Input(t1, { t1 = it }, "Target 1", Modifier.weight(1f), number = true)
                Input(t2, { t2 = it }, "Target 2 (optional)", Modifier.weight(1f), number = true)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Input(cost, { cost = it }, "Costs / share", Modifier.weight(1f), number = true)
                Input(win, { win = it }, "Your win rate %", Modifier.weight(1f), number = true)
            }
        }
    }
    if (entry.isBlank() || stop.isBlank() || t1.isBlank()) return
    val r = runCatching { Plan.rr(long, Plan.n(entry), Plan.n(stop), listOf(Plan.n(t1), Plan.n(t2)), Plan.n(cost), Plan.n(win)) }
    r.exceptionOrNull()?.let { Banner(it.message, Pal.down); return }
    val x = r.getOrThrow()
    for ((i, t) in x.targets.withIndex()) {
        val ok = t.r >= Plan.MIN_R
        Glass(Modifier.fillMaxWidth()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Target ${i + 1} · ${Plan.f(t.target)}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                Tag(Plan.f(t.r, 2) + " R", if (ok) Pal.up else Pal.warn)
            }
            Spacer(Modifier.height(6.dp))
            Text("Risk $${Plan.f(x.risk)} a share to make $${Plan.f(t.reward)}. You need to win ${Plan.f(t.breakeven, 1)}% of the time to break even.", style = MaterialTheme.typography.bodyMedium)
            t.expectancy?.let { Text("At your win rate: ${String.format(Locale.US, "%+.2f", it)} R a trade on average.", style = MaterialTheme.typography.bodyMedium, color = if (it >= 0) Pal.up else Pal.down) }
            if (!ok) Text("Below ${Plan.f(Plan.MIN_R, 0)} : 1. Many traders skip setups that pay less than twice what they risk.", style = MaterialTheme.typography.bodySmall, color = Pal.warn, modifier = Modifier.padding(top = 6.dp))
        }
    }
}

@Composable
private fun DecayTool() {
    var lev by rememberSaveable { mutableStateOf(3.0) }
    var vol by rememberSaveable { mutableStateOf("20") }
    var days by rememberSaveable { mutableStateOf("20") }
    HoldingCalc()
    Section("Quick estimate", "Daily-reset funds lose value in a choppy market even when the index ends flat. This estimates that drag for your holding period.") {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Segmented(listOf(2.0, 3.0), lev, { "${it.toInt()}x fund" }) { lev = it }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Input(vol, { vol = it }, "Index volatility % a year", Modifier.weight(1f), number = true)
                Input(days, { days = it.filter(Char::isDigit).take(4) }, "Trading days held", Modifier.weight(1f), number = true)
            }
        }
    }
    val v = Plan.n(vol) ?: return
    val d = days.toIntOrNull() ?: return
    val drag = Plan.decayPct(lev, v, d)
    Result(
        "Estimated drag if the index ends flat", listOf(
            "1 week (5 days)" to Plan.f(Plan.decayPct(lev, v, 5), 2) + "%",
            "1 month (21 days)" to Plan.f(Plan.decayPct(lev, v, 21), 2) + "%",
            "1 year (252 days)" to Plan.f(Plan.decayPct(lev, v, 252), 1) + "%",
        ), "−" + Plan.f(drag, 2) + "%",
        "An estimate from the volatility you enter; real results depend on the path. Leveraged ETFs are meant for short holds and can lose value fast.",
    )
}
