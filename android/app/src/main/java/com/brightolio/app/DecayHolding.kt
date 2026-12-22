@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.net.URLEncoder
import java.time.LocalDate
import java.util.Locale

/** What holding a leveraged fund really did (GET /api/tools/decay, src/trading/levdecay.js). */
data class Holding(
    val symbol: String, val leverage: Double, val plain: String, val from: String, val to: String, val days: Int,
    val fund: Double, val index: Double, val simple: Double, val gap: Double, val path: Double, val rest: Double, val worstDrop: Double,
    val volUsed: Double?, val holds: List<Pair<String, Double>>, val fundLine: List<Double>, val simpleLine: List<Double>, val source: String, val riskNote: String,
)

object Decay {
    fun parse(o: JSONObject): Holding {
        val pts = o.optJSONArray("points")?.objects().orEmpty()
        return Holding(
            o.optString("symbol"), o.optDouble("leverage", 3.0), o.optString("plain"), o.optString("from"), o.optString("to"), o.optInt("days"),
            o.optDouble("fund"), o.optDouble("index"), o.optDouble("simple"), o.optDouble("gap"), o.optDouble("path"), o.optDouble("rest"), o.optDouble("worstDrop"),
            o.num("volUsed"), o.optJSONArray("holds")?.objects()?.map { it.optString("name") to it.optDouble("flat") }.orEmpty(),
            pts.map { 100 + it.optDouble("fund") }, pts.map { 100 + it.optDouble("simple") }, o.optString("source"), o.optString("riskNote"),
        )
    }

    fun path(symbol: String, from: String, to: String) =
        "/tools/decay?symbol=" + URLEncoder.encode(symbol, "UTF-8") + "&from=" + URLEncoder.encode(from, "UTF-8") + "&to=" + URLEncoder.encode(to, "UTF-8")

    /** A date the server takes: YYYY-MM-DD. */
    fun validDay(s: String) = Regex("""\d{4}-\d{2}-\d{2}""").matches(s) && runCatching { LocalDate.parse(s) }.isSuccess

    fun pct(v: Double) = (if (v > 0) "+" else "") + String.format(Locale.US, "%.2f", v) + "%"
    fun points(v: Double) = (if (v > 0) "+" else "") + String.format(Locale.US, "%.2f", v) + " points"
}

/** Pick a fund and dates (or a fund you hold) and see what it returned next to its multiple of the index. */
@Composable
fun HoldingCalc() {
    val list = rememberLoaded("decayfunds") { Api.obj("/tools/decay") }
    val funds = list.data?.optJSONArray("funds")?.objects().orEmpty()
    val mine = list.data?.optJSONArray("mine")?.objects().orEmpty()
    var symbol by rememberSaveable { mutableStateOf("TQQQ") }
    var from by rememberSaveable { mutableStateOf(LocalDate.now().minusDays(182).toString()) }
    var to by rememberSaveable { mutableStateOf(LocalDate.now().toString()) }
    var res by remember { mutableStateOf<Holding?>(null) }
    val act = rememberAction()
    val run = { act.run { res = Decay.parse(Api.obj(Decay.path(symbol, from, to))); null } }
    Section("Leveraged ETF holding", "A 3× fund aims for 3 times one day's move, not 3 times the move over weeks. See what a hold returned next to its multiple of the index.") {
        when {
            list.data == null && list.error == null -> Skeleton(Modifier.fillMaxWidth().height(48.dp))
            list.error != null -> Banner(list.error, Pal.down)
            else -> {
                if (mine.isNotEmpty()) {
                    Text("You hold", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(vertical = 6.dp)) {
                        for (m in mine) Pill("${m.optString("symbol")}, ${m.optInt("days")} d", false) {
                            symbol = m.optString("symbol"); from = m.optString("since"); to = LocalDate.now().toString(); run()
                        }
                    }
                }
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(funds) { f -> Pill("${f.optString("symbol")} · ${f.optInt("leverage")}×", f.optString("symbol") == symbol) { symbol = f.optString("symbol") } }
                }
                funds.firstOrNull { it.optString("symbol") == symbol }?.let { Text(it.optString("name"), style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp)) }
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Input(from, { from = it.take(10) }, "First day", Modifier.weight(1f), hint = "YYYY-MM-DD")
                    Input(to, { to = it.take(10) }, "Last day", Modifier.weight(1f), hint = "YYYY-MM-DD")
                }
                Spacer(Modifier.height(10.dp))
                GradientButton("Calculate", Modifier.fillMaxWidth(), enabled = Decay.validDay(from) && Decay.validDay(to), busy = act.busy) { run() }
                ActionResult(act)
            }
        }
    }
    res?.let { HoldingResult(it) }
}

@Composable
internal fun HoldingResult(r: Holding) {
    val x = "${r.leverage.toInt()}×"
    Glass(Modifier.fillMaxWidth()) {
        Text("${r.symbol} from ${r.from} to ${r.to}", style = MaterialTheme.typography.titleMedium)
        Banner(r.riskNote, Pal.warn, Modifier.padding(vertical = 8.dp))
        Stats(listOf("The fund returned" to Decay.pct(r.fund), "$x the index's move" to Decay.pct(r.simple), "Difference" to Decay.points(r.gap), "Deepest drop" to Decay.pct(r.worstDrop)))
        Spacer(Modifier.height(10.dp))
        TwoLines(r.fundLine, r.simpleLine)
        Text("Colored line: \$100 in the fund. Grey: \$100 at $x the index's move.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
        Spacer(Modifier.height(10.dp))
        Text("Where the difference came from", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
        for ((k, v) in listOf(
            "The index (${r.plain}) moved" to Decay.pct(r.index),
            (if (r.path < 0) "Resetting every day: ups and downs cost" else "Resetting every day: a one-way move helped") to Decay.points(r.path),
            "Fees, financing and tracking" to Decay.points(r.rest),
        )) Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
            Text(k, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
            Text(v, style = MaterialTheme.typography.bodyMedium.merge(Num))
        }
        if (r.holds.isNotEmpty()) {
            Spacer(Modifier.height(12.dp))
            Text("If the index ends where it started" + (r.volUsed?.let { ", at ${String.format(Locale.US, "%.1f", it)}% a year volatility" } ?: ""), style = MaterialTheme.typography.labelMedium, color = Pal.muted)
            for ((name, v) in r.holds) Row(Modifier.fillMaxWidth().padding(top = 4.dp)) {
                Text("Held $name", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                Text(Decay.pct(v), style = MaterialTheme.typography.bodyMedium.merge(Num), color = if (v < 0) Pal.down else Pal.up)
            }
        }
        Text("${r.source}. ${r.days} trading days. The past does not repeat; this is arithmetic, not a forecast.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 10.dp))
    }
}

@Composable
private fun TwoLines(a: List<Double>, b: List<Double>) {
    val main = MaterialTheme.colorScheme.primary; val grey = Pal.muted; val grid = Pal.stroke
    Canvas(Modifier.fillMaxWidth().height(150.dp)) {
        val all = a + b
        if (a.size < 2 || all.isEmpty()) return@Canvas
        val lo = all.min(); val hi = all.max(); val span = (hi - lo).takeIf { it > 0 } ?: 1.0
        fun X(i: Int, n: Int) = i * size.width / (n - 1).coerceAtLeast(1)
        fun Y(v: Double) = (size.height - (v - lo) / span * size.height).toFloat()
        drawLine(grid, Offset(0f, Y(100.0)), Offset(size.width, Y(100.0)), 2f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 8f)))
        fun line(v: List<Double>, c: Color, w: Float) = drawPath(Path().apply { v.forEachIndexed { i, y -> if (i == 0) moveTo(X(i, v.size), Y(y)) else lineTo(X(i, v.size), Y(y)) } }, c, style = Stroke(w))
        line(b, grey, 3f); line(a, main, 5f)
    }
}
