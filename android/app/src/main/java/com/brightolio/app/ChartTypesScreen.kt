package com.brightolio.app

import androidx.compose.foundation.Canvas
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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.Locale
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.pow
import kotlin.math.roundToLong
import kotlin.math.sqrt

/**
 * WS-01 in the app: the Workspace's chart types on one phone screen (the website's public/ws-core.js math and
 * KINDS words). The website's board of panels stays on the website; here one symbol is drawn in the type you pick.
 */
object ChartKinds {
    enum class Draw { Candles, Line, Area, Baseline, Volume, Percent, Table }
    data class Kind(val id: String, val name: String, val group: String, val about: String, val draw: Draw)
    val KINDS = listOf(
        Kind("candles", "Candles", "Price", "Open, high, low and close of each bar.", Draw.Candles),
        Kind("heikin", "Heikin-Ashi", "Price", "Averaged candles that smooth a trend. The prices drawn are averages, not trades.", Draw.Candles),
        Kind("line", "Line", "Price", "The closes.", Draw.Line),
        Kind("area", "Area", "Price", "The closes with the space below filled.", Draw.Area),
        Kind("baseline", "Baseline", "Price", "Above or below the first close on screen.", Draw.Baseline),
        Kind("renko", "Renko", "Price moves only", "A new brick each time the close moves one brick (the average true range). Time is left out.", Draw.Candles),
        Kind("linebreak", "Three-line break", "Price moves only", "A new line on a new close beyond the last line; a turn needs a close beyond the last three. Time is left out.", Draw.Candles),
        Kind("volume", "Volume", "Volume", "The shares traded in each bar, green when the price rose, with the average of 20 bars.", Draw.Volume),
        Kind("drawdown", "Fall from the high", "Study", "How far each close was below the highest close before it.", Draw.Percent),
        Kind("volatility", "Volatility", "Study", "How much the closes moved over 20 bars, as a yearly rate.", Draw.Percent),
        Kind("periods", "Returns by period", "Study", "The change over the last week, month, 3 and 6 months, this year and a year.", Draw.Table),
    )
    val PER_YEAR = mapOf("5Min" to 252.0 * 78, "30Min" to 252.0 * 13, "1Hour" to 252.0 * 6.5, "1Day" to 252.0, "1Week" to 52.0)

    fun heikin(b: List<Bar>): List<Bar> {
        val out = ArrayList<Bar>()
        for (x in b) { val c = (x.o + x.h + x.l + x.c) / 4; val p = out.lastOrNull(); val o = if (p != null) (p.o + p.c) / 2 else (x.o + x.c) / 2
            out.add(Bar(x.t, o, maxOf(x.h, o, c), minOf(x.l, o, c), c, x.v)) }
        return out
    }
    /** A round box size near the average true range of the last bars. */
    fun boxSize(b: List<Bar>, n: Int = 14): Double {
        val l = b.takeLast(maxOf(n * 4, 60))
        val tr = l.mapIndexed { i, x -> if (i > 0) maxOf(x.h - x.l, abs(x.h - l[i - 1].c), abs(x.l - l[i - 1].c)) else x.h - x.l }
        val a = (tr.sum() / maxOf(1, tr.size)).takeIf { it > 0 } ?: ((b.lastOrNull()?.c ?: 1.0) * 0.01)
        val p = 10.0.pow(floor(log10(a))); val m = a / p
        val r = (if (m < 1.5) 1.0 else if (m < 2.25) 2.0 else if (m < 3.5) 2.5 else if (m < 7.5) 5.0 else 10.0) * p
        return String.format(Locale.US, "%.2g", r).toDouble()
    }
    fun renko(b: List<Bar>, box: Double = boxSize(b)): List<Bar> {
        if (b.isEmpty() || box <= 0) return emptyList()
        val out = ArrayList<Bar>(); var top = (b[0].c / box).roundToLong() * box; var bot = top
        for (x in b) { var g = 0
            while (x.c >= top + box && g++ < 500) { out.add(Bar(x.t, top, top + box, top, top + box, 0.0)); bot = top; top += box }
            while (x.c <= bot - box && g++ < 500) { out.add(Bar(x.t, bot, bot, bot - box, bot - box, 0.0)); top = bot; bot -= box } }
        return out
    }
    fun lineBreak(b: List<Bar>, n: Int = 3): List<Bar> {
        data class L(val t: Long, val o: Double, val c: Double, val up: Boolean)
        val out = ArrayList<L>(); var prev = b.firstOrNull()?.c ?: return emptyList()
        for (x in b.drop(1)) { val last = out.takeLast(n); val c = x.c
            if (last.isEmpty()) { if (c != prev) out.add(L(x.t, prev, c, c > prev)); prev = c; continue }
            val hi = last.maxOf { maxOf(it.o, it.c) }; val lo = last.minOf { minOf(it.o, it.c) }; val z = last.last()
            if (if (z.up) c > z.c else c > hi) out.add(L(x.t, if (z.up) z.c else z.o, c, true))
            else if (if (z.up) c < lo else c < z.c) out.add(L(x.t, if (z.up) z.o else z.c, c, false)) }
        return out.map { Bar(it.t, it.o, maxOf(it.o, it.c), minOf(it.o, it.c), it.c, 0.0) }
    }
    fun drawdown(c: List<Double>): List<Double> { var m = Double.NEGATIVE_INFINITY; return c.map { m = maxOf(m, it); (it / m - 1) * 100 } }
    fun volatility(c: List<Double>, per: Double = 252.0, n: Int = 20): List<Double?> {
        val r = c.mapIndexed { i, x -> if (i > 0) ln(x / c[i - 1]) else 0.0 }
        return c.indices.map { i -> if (i < n) null else { val w = r.subList(i - n + 1, i + 1); val m = w.average(); sqrt(w.sumOf { (it - m) * (it - m) } / (n - 1) * per) * 100 } }
    }
    fun avg20(v: List<Double>): List<Double?> = v.indices.map { i -> if (i < 19) null else v.subList(i - 19, i + 1).average() }
    /** Change since the last close on or before each date; null when the history doesn't go back that far. */
    fun periods(b: List<Bar>): List<Pair<String, Double?>> {
        val l = b.lastOrNull() ?: return emptyList()
        val d = java.time.Instant.ofEpochMilli(l.t).atZone(java.time.ZoneOffset.UTC).toLocalDate()
        fun back(m: Long) = d.minusMonths(m).atStartOfDay(java.time.ZoneOffset.UTC).toInstant().toEpochMilli()
        val yearStart = java.time.LocalDate.of(d.year, 1, 1).atStartOfDay(java.time.ZoneOffset.UTC).toInstant().toEpochMilli() - 1
        return listOf("1 week" to l.t - 7 * 86_400_000L, "1 month" to back(1), "3 months" to back(3), "6 months" to back(6), "This year" to yearStart, "1 year" to back(12))
            .map { (name, t) -> name to b.lastOrNull { it.t <= t }?.let { (l.c / it.c - 1) * 100 } }
    }
    /** The bars a kind draws as candles. */
    fun candles(id: String, b: List<Bar>) = when (id) { "heikin" -> heikin(b); "renko" -> renko(b); "linebreak" -> lineBreak(b); else -> b }
    fun pct(v: Double?) = if (v == null) "-" else (if (v > 0) "+" else "") + String.format(Locale.US, "%.2f", v) + "%"
}

@Composable
fun ChartTypesScreen(start: String? = null) {
    val app = LocalApp.current
    var symbol by rememberSaveable { mutableStateOf(start ?: "SPY") }
    var typed by rememberSaveable { mutableStateOf(start ?: "SPY") }
    var range by rememberSaveable { mutableStateOf(Range.Y1) }
    var kindId by rememberSaveable { mutableStateOf("candles") }
    val kind = ChartKinds.KINDS.first { it.id == kindId }
    // Returns by period needs a year and more of daily bars.
    val r = if (kind.draw == ChartKinds.Draw.Table && range.days < 366) Range.Y5 else range
    val bars = rememberLoaded(symbol, r) { Repo.bars(symbol, r) }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Chart types") { app.back() }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
            Row(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Input(typed, { typed = it.uppercase().filter { c -> c.isLetterOrDigit() || c == '.' || c == '/' }.take(12) }, "Symbol", Modifier.weight(1f))
                SoftButton("Show", Modifier.padding(top = 8.dp), enabled = typed.isNotBlank()) { symbol = typed.trim() }
            }
            SymSteps("types", symbol, Modifier.padding(horizontal = 20.dp))
            Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (k in ChartKinds.KINDS) Pill(k.name, k.id == kindId) { kindId = k.id }
            }
            if (kind.draw != ChartKinds.Draw.Table) Segmented(Range.entries, range, { it.label }, Modifier.padding(horizontal = 20.dp)) { range = it }
            Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()) {
                Text("$symbol · ${kind.name}", style = MaterialTheme.typography.titleMedium)
                Text("${kind.group}: ${kind.about}", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(bottom = 8.dp))
                val b = bars.data
                when {
                    b == null && bars.error == null -> SkeletonRows(3)
                    b == null -> Problem(bars.error ?: "", bars::refresh)
                    b.size < 2 -> Text("No prices for $symbol in this range.", color = Pal.muted)
                    else -> KindChart(kind, b, r)
                }
            }
            Text("Charts show what happened. They are not a forecast or a recommendation. The website's Workspace keeps several panels side by side.",
                style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp))
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun KindChart(kind: ChartKinds.Kind, b: List<Bar>, r: Range) {
    val closes = b.map { it.c }
    when (kind.draw) {
        ChartKinds.Draw.Candles -> {
            val c = ChartKinds.candles(kind.id, b)
            if (c.size < 2) Text("Not enough moves in this range for ${kind.name}. Try a longer one.", color = Pal.muted)
            else CandleChart(c, showVolume = kind.id == "candles" || kind.id == "heikin", description = "${kind.name} chart")
            if (kind.id == "renko") Text("Brick size: ${Fmt.money(ChartKinds.boxSize(b))}", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
        }
        ChartKinds.Draw.Line -> SeriesChart(closes, kind.name)
        ChartKinds.Draw.Area -> SeriesChart(closes, kind.name, fill = true)
        ChartKinds.Draw.Baseline -> SeriesChart(closes, kind.name, base = closes.first())
        ChartKinds.Draw.Volume -> VolumeChart(b)
        ChartKinds.Draw.Percent -> {
            val v = if (kind.id == "drawdown") ChartKinds.drawdown(closes) else ChartKinds.volatility(closes, ChartKinds.PER_YEAR[r.timeframe] ?: 252.0).filterNotNull()
            if (v.size < 2) Text("Not enough bars in this range. Try a longer one.", color = Pal.muted)
            else {
                SeriesChart(v, kind.name, base = if (kind.id == "drawdown") 0.0 else null, percent = true)
                Text(if (kind.id == "drawdown") "Now ${ChartKinds.pct(v.last())}; the deepest ${ChartKinds.pct(v.min())}." else "Now ${String.format(Locale.US, "%.1f", v.last())}% a year.",
                    style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 6.dp))
            }
        }
        ChartKinds.Draw.Table -> Column {
            for ((name, v) in ChartKinds.periods(b)) Row(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
                Text(name, Modifier.weight(1f)); Text(ChartKinds.pct(v), color = if (v == null) Pal.muted else if (v >= 0) Pal.up else Pal.down)
            }
        }
    }
}

/** One line, optionally filled, or split above and below a base. */
@Composable
private fun SeriesChart(v: List<Double>, name: String, fill: Boolean = false, base: Double? = null, percent: Boolean = false) {
    val tm = rememberTextMeasurer(); val up = Pal.up; val down = Pal.down; val line = androidx.compose.material3.MaterialTheme.colorScheme.primary; val mu = Pal.muted; val grid = Pal.card
    Canvas(Modifier.fillMaxWidth().height(240.dp).semantics { contentDescription = "$name chart" }) {
        val pr = 56.dp.toPx(); var lo = v.min(); var hi = v.max(); base?.let { lo = minOf(lo, it); hi = maxOf(hi, it) }
        val pad = (hi - lo).takeIf { it > 0 }?.times(0.08) ?: (abs(hi) * 0.01 + 1e-9); lo -= pad; hi += pad
        val w = size.width - pr; val h = size.height
        fun x(i: Int) = w * i / (v.size - 1).coerceAtLeast(1)
        fun y(p: Double) = ((hi - p) / (hi - lo) * (h - 24.dp.toPx()) + 8.dp.toPx()).toFloat()
        for (n in 0..4) { val p = lo + (hi - lo) * n / 4; drawLine(grid, Offset(0f, y(p)), Offset(w, y(p)), 1f)
            drawText(tm, if (percent) String.format(Locale.US, "%.1f%%", p) else String.format(Locale.US, if (p < 10) "%.3f" else "%.2f", p), Offset(w + 6, y(p) - 7), TextStyle(fontSize = 10.sp, color = mu)) }
        base?.let { drawLine(mu, Offset(0f, y(it)), Offset(w, y(it)), 1f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f))) }
        if (base != null) {
            for (i in 1 until v.size) drawLine(if ((v[i] + v[i - 1]) / 2 >= base) up else down, Offset(x(i - 1), y(v[i - 1])), Offset(x(i), y(v[i])), 2.dp.toPx())
        } else {
            val path = Path().apply { v.forEachIndexed { i, p -> if (i == 0) moveTo(x(i), y(p)) else lineTo(x(i), y(p)) } }
            if (fill) drawPath(Path().apply { addPath(path); lineTo(x(v.size - 1), h); lineTo(0f, h); close() }, line.copy(alpha = 0.18f))
            drawPath(path, line, style = Stroke(2.dp.toPx()))
        }
    }
}

@Composable
private fun VolumeChart(b: List<Bar>) {
    val shown = b.takeLast(160); val avg = ChartKinds.avg20(b.map { it.v }).takeLast(160)
    val up = Pal.up; val down = Pal.down; val mu = Pal.muted
    Canvas(Modifier.fillMaxWidth().height(220.dp).semantics { contentDescription = "Volume chart" }) {
        val hi = (shown.maxOf { it.v }).takeIf { it > 0 } ?: return@Canvas
        val step = size.width / shown.size; val bw = (step * 0.7f).coerceAtLeast(1f)
        shown.forEachIndexed { i, x -> val prev = if (i > 0) shown[i - 1].c else x.o; val bh = (x.v / hi * size.height).toFloat()
            drawRect(if (x.c >= prev) up else down, Offset(step * i + (step - bw) / 2, size.height - bh), Size(bw, bh)) }
        val path = Path(); var started = false
        avg.forEachIndexed { i, a -> if (a != null) { val px = step * i + step / 2; val py = (size.height - a / hi * size.height).toFloat(); if (!started) { path.moveTo(px, py); started = true } else path.lineTo(px, py) } }
        drawPath(path, mu, style = Stroke(1.5.dp.toPx()))
    }
    Text("Latest bar: ${String.format(Locale.US, "%,.0f", b.last().v)} shares. The grey line is the average of 20 bars.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
}
