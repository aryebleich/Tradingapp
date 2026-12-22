@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import org.json.JSONObject

// ---------------- Backtest (POST /api/backtest) ----------------

object Backtest {
    /** The website's ready-made rules (src/trading/engine.js PRESETS), with a plain line about each. */
    data class Preset(val name: String, val about: String, val entry: String, val exit: String)
    val PRESETS = listOf(
        Preset("SMA cross", "Buy when the 20-day average crosses above the 100-day; sell when it crosses back.", "SMA(20) crosses_above SMA(100)", "SMA(20) crosses_below SMA(100)"),
        Preset("RSI dip in uptrend", "Buy a short dip (RSI under 30) while above the 200-day average; sell when RSI recovers above 60.", "RSI(14) < 30\nClose > SMA(200)", "RSI(14) > 60"),
        Preset("Bollinger revert", "Buy below the lower Bollinger band; sell back at the 20-day average.", "Close < BBL(20,2)", "Close > SMA(20)"),
        Preset("Breakout", "Buy a new 55-day high; sell at a 20-day low.", "Close > HIGH(55)", "Close < LOW(20)"),
        Preset("MACD trend", "Buy when MACD crosses above its signal line in an uptrend; sell when it crosses back.", "MACD(12,26) crosses_above MACDSIG(12,26,9)\nClose > SMA(200)", "MACD(12,26) crosses_below MACDSIG(12,26,9)"),
        Preset("Momentum 12m", "Hold while the past year's return is positive and price is above the 50-day average.", "ROC(252) > 0\nClose > SMA(50)", "ROC(252) < 0"),
    )
    val STARTS = listOf("2016-01-01" to "10 years", "2021-01-01" to "5 years", "2023-01-01" to "3 years")

    data class Point(val date: String, val eq: Double, val bh: Double)
    data class Trade(val entryDate: String, val exitDate: String, val pnlPct: Double?, val reason: String)
    data class Fold(val from: String, val to: String, val ret: Double?, val bh: Double?)
    data class Result(
        val symbol: String, val ret: Double?, val bh: Double?, val cagr: Double?, val dd: Double?, val sharpe: Double?, val trades: Int, val win: Double?, val exposure: Double?,
        val holding: Boolean, val curve: List<Point>, val recent: List<Trade>, val p5: Double?, val median: Double?, val p95: Double?, val probLoss: Double?,
        val folds: List<Fold>, val beatRate: Double?,
    )

    fun body(symbol: String, p: Preset, start: String, sl: String, tp: String): JSONObject = JSONObject()
        .put("symbol", symbol.trim().uppercase()).put("entry", p.entry).put("exit", p.exit).put("start", start)
        .put("sl", sl.toDoubleOrNull() ?: 0.0).put("tp", tp.toDoubleOrNull() ?: 0.0).put("size", 100).put("capital", 10000)

    private fun d(s: Any?) = (s as? String)?.take(10) ?: s?.toString().orEmpty()

    fun parse(o: JSONObject): Result {
        val m = o.optJSONObject("m") ?: JSONObject()
        val pr = o.optJSONObject("projection")
        val wf = o.optJSONObject("walkForward")
        return Result(
            o.optString("symbol"), m.num("ret"), m.num("bh"), m.num("cagr"), m.num("dd"), m.num("sharpe"), m.optInt("trades"), m.num("win"), m.num("exposure"), o.optBoolean("holding"),
            o.optJSONArray("curve")?.objects().orEmpty().mapNotNull { c -> c.num("eq")?.let { Point(d(c.opt("d")), it, c.num("bh") ?: it) } },
            o.optJSONArray("trades")?.objects().orEmpty().map { Trade(d(it.opt("entryDate")), d(it.opt("exitDate")), it.num("pnlPct"), it.optString("reason")) }.reversed(),
            pr?.num("p5"), pr?.num("median"), pr?.num("p95"), pr?.num("probLoss"),
            wf?.optJSONArray("folds")?.objects().orEmpty().map { Fold(d(it.opt("from")), d(it.opt("to")), it.num("ret"), it.num("bh")) }, wf?.num("beatRate"),
        )
    }

    /** One honest line comparing the rules with simply holding. */
    fun verdict(r: Result): String {
        val ret = r.ret ?: return "No result."
        val bh = r.bh ?: return "The rules returned ${Fmt.pct(ret)}."
        return when {
            r.trades == 0 -> "The rules never traded in this period."
            ret > bh -> "The rules beat simply holding ${r.symbol} by ${"%.0f".format(ret - bh)} points here. Past results don't predict future ones, and a rule tuned to the past often does worse later."
            else -> "Simply holding ${r.symbol} did better, by ${"%.0f".format(bh - ret)} points. That's common: most timing rules trail buy-and-hold after costs."
        }
    }
}

@Composable
fun BacktestScreen() {
    val app = LocalApp.current
    var symbol by rememberSaveable { mutableStateOf("SPY") }
    var preset by rememberSaveable { mutableStateOf(Backtest.PRESETS[0].name) }
    var start by rememberSaveable { mutableStateOf(Backtest.STARTS[0].first) }
    var sl by rememberSaveable { mutableStateOf("") }
    var tp by rememberSaveable { mutableStateOf("") }
    var result by remember { mutableStateOf<Backtest.Result?>(null) }
    var scrub by remember { mutableStateOf<Int?>(null) }
    val act = rememberAction()
    val p = Backtest.PRESETS.first { it.name == preset }
    val pad = Modifier.padding(horizontal = 20.dp)
    LazyColumn(Modifier.fillMaxSize().navigationBarsPadding().imePadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { BackHeader("Backtest") { app.back() } }
        item {
            Section("Rules", p.about, pad) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (x in Backtest.PRESETS) Pill(x.name, x.name == preset) { preset = x.name }
                }
                Text(p.entry.replace("\n", " and ") + "  →  " + p.exit, style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.faint, modifier = Modifier.padding(top = 10.dp))
            }
        }
        item {
            Section("Test on", modifier = pad) {
                Input(symbol, { symbol = it.uppercase().take(10) }, "Symbol", hint = "SPY")
                Segmented(Backtest.STARTS.map { it.first }, start, { s -> Backtest.STARTS.first { it.first == s }.second }, Modifier.padding(top = 10.dp)) { start = it }
                Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Input(sl, { sl = it.filter { c -> c.isDigit() || c == '.' }.take(5) }, "Stop loss %", Modifier.weight(1f), number = true, hint = "optional")
                    Input(tp, { tp = it.filter { c -> c.isDigit() || c == '.' }.take(5) }, "Take profit %", Modifier.weight(1f), number = true, hint = "optional")
                }
                GradientButton("Run backtest", Modifier.fillMaxWidth().padding(top = 12.dp), enabled = symbol.isNotBlank() && !act.busy, busy = act.busy) {
                    act.run { result = Backtest.parse(Api.post("/backtest", Backtest.body(symbol, p, start, sl, tp))); scrub = null; null }
                }
                ActionResult(act, Modifier.padding(top = 8.dp))
                Text("Starts with \$10,000, all in on each signal, 0.15% cost a trade. Signals use the day before; trades fill at the close.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 8.dp))
            }
        }
        result?.let { r ->
            item {
                Glass(pad.fillMaxWidth()) {
                    val pt = scrub?.let { r.curve.getOrNull(it) } ?: r.curve.lastOrNull()
                    Text(if (scrub != null && pt != null) pt.date else "${r.symbol} · ${preset}", style = MaterialTheme.typography.labelLarge, color = Pal.muted)
                    Row(verticalAlignment = Alignment.Bottom) {
                        Text(Fmt.money(pt?.eq), style = MaterialTheme.typography.headlineMedium.merge(Num), modifier = Modifier.weight(1f))
                        Text("holding: ${Fmt.money(pt?.bh)}", style = MaterialTheme.typography.bodyMedium.merge(Num), color = Pal.muted)
                    }
                    if (r.curve.size > 1) TouchChart(r.curve.map { it.eq }, Modifier.padding(top = 8.dp), height = 180.dp, baseline = 10000.0, description = "Backtest value over time") { scrub = it }
                    Text(Backtest.verdict(r), style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 8.dp))
                    FlowRow(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), maxItemsInEachRow = 3) {
                        Cell("Rules", Xray.whole(r.ret, true), Modifier.weight(1f))
                        Cell("Holding", Xray.whole(r.bh, true), Modifier.weight(1f))
                        Cell("Worst fall", r.dd?.let { "-${it.toInt()}%" } ?: "–", Modifier.weight(1f))
                        Cell("Trades", "${r.trades}", Modifier.weight(1f))
                        Cell("Won", r.win?.takeIf { !it.isNaN() }?.let { "${it.toInt()}%" } ?: "–", Modifier.weight(1f))
                        Cell("In market", r.exposure?.let { "${it.toInt()}%" } ?: "–", Modifier.weight(1f))
                    }
                    if (r.holding) Text("The rules would be holding ${r.symbol} now.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 8.dp))
                }
            }
            if (r.median != null) item {
                Section("Next year, by chance", "2,000 reshuffles of the test's own daily moves. Not a forecast: a range of what this pattern could do.", pad) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), maxItemsInEachRow = 2) {
                        Cell("Bad year (1 in 20)", Fmt.pct(r.p5), Modifier.weight(1f))
                        Cell("Middle", Fmt.pct(r.median), Modifier.weight(1f))
                        Cell("Good year (1 in 20)", Fmt.pct(r.p95), Modifier.weight(1f))
                        Cell("Chance of a loss", r.probLoss?.let { "${it.toInt()}%" } ?: "–", Modifier.weight(1f))
                    }
                }
            }
            if (r.folds.isNotEmpty()) item {
                Section("Walk-forward", "The period split into ${r.folds.size} parts. Rules that only win in one part are luck more often than skill.", pad) {
                    for (f in r.folds) Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("${f.from.take(7)} to ${f.to.take(7)}", Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium.merge(Num))
                        Text(Xray.whole(f.ret, true), style = MaterialTheme.typography.bodyMedium.merge(Num), color = if ((f.ret ?: 0.0) >= (f.bh ?: 0.0)) Pal.up else Pal.down)
                        Text("  vs ${Xray.whole(f.bh, true)}", style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted)
                    }
                    r.beatRate?.let { Text("Beat holding in ${it.toInt()}% of the parts.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 4.dp)) }
                }
            }
            if (r.recent.isNotEmpty()) item {
                Section("Latest trades", modifier = pad) {
                    for (t in r.recent.take(8)) Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("${t.entryDate} → ${t.exitDate}", style = MaterialTheme.typography.bodyMedium.merge(Num))
                            Text(t.reason.replaceFirstChar { it.uppercase() }, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                        }
                        Text(Fmt.pct(t.pnlPct), style = MaterialTheme.typography.bodyMedium.merge(Num), color = if ((t.pnlPct ?: 0.0) >= 0) Pal.up else Pal.down)
                    }
                }
            }
            item {
                SoftButton("Write your own rules on the website", pad.fillMaxWidth()) { app.open(Screen.Web("/app#/backtest?web=1")) }
            }
        }
        item { Spacer(Modifier.height(24.dp)) }
    }
}

@Composable
private fun Cell(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier.clip(RoundedCornerShape(14.dp)).background(Pal.cardHi).padding(10.dp)) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = Pal.muted, maxLines = 1)
        Text(value, style = MaterialTheme.typography.titleSmall.merge(Num), maxLines = 1)
    }
}
