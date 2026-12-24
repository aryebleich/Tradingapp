package com.brightolio.app

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt

/** Chart maths, kept apart from drawing so it is unit-tested (ChartTest). */
object ChartMath {
    /** The index under a finger at [x] on a chart [width] wide with [n] points. */
    fun indexAt(x: Float, width: Float, n: Int): Int = if (n <= 1 || width <= 0f) 0 else ((x / width) * (n - 1)).roundToInt().coerceIn(0, n - 1)

    /** Low and high with a little room above and below, so the line never touches the edges. */
    fun bounds(values: List<Double>, baseline: Double? = null): Pair<Double, Double> {
        var lo = values.minOrNull() ?: 0.0
        var hi = values.maxOrNull() ?: 1.0
        if (baseline != null) { lo = minOf(lo, baseline); hi = maxOf(hi, baseline) }
        val pad = ((hi - lo).takeIf { it > 0 } ?: (Math.abs(hi) * 0.01).takeIf { it > 0 } ?: 1.0) * 0.08
        return (lo - pad) to (hi + pad)
    }

    /** Simple moving average over [n] points; null until there are [n] points. */
    fun sma(values: List<Double>, n: Int): List<Double?> {
        if (n <= 0) return values.map { null }
        val out = ArrayList<Double?>(values.size); var sum = 0.0
        values.forEachIndexed { i, v -> sum += v; if (i >= n) sum -= values[i - n]; out.add(if (i >= n - 1) sum / n else null) }
        return out
    }

    /** Reduces a long series to at most [max] points (every k-th, always keeping the last). */
    fun thin(values: List<Double>, max: Int = 400): List<Int> {
        if (values.size <= max) return values.indices.toList()
        val step = values.size.toDouble() / max
        val out = (0 until max).map { (it * step).toInt() }.toMutableList()
        if (out.last() != values.lastIndex) out.add(values.lastIndex)
        return out
    }
}

/**
 * The main chart: a smooth line with a soft gradient under it and a dashed line at the starting value.
 * Drag a finger along it to read any point: a crosshair follows the finger with a tick on each new point,
 * and [onScrub] reports the index (null when the finger lifts). The line draws itself in when the data changes.
 */
@Composable
fun TouchChart(
    values: List<Double>,
    modifier: Modifier = Modifier,
    height: Dp = 220.dp,
    baseline: Double? = values.firstOrNull(),
    color: Color? = null,
    description: String = "Price chart",
    onScrub: (Int?) -> Unit = {},
) {
    val height = Compact.chart(height, LocalCompact.current)
    val p = Pal
    val up = (values.lastOrNull() ?: 0.0) >= (baseline ?: values.firstOrNull() ?: 0.0)
    val line = color ?: if (up) p.up else p.down
    var touch by remember { mutableStateOf<Int?>(null) }
    val report by rememberUpdatedState(onScrub)
    val reveal = remember { Animatable(0f) }
    LaunchedEffect(values) { reveal.snapTo(0f); reveal.animateTo(1f, tween(700, easing = FastOutSlowInEasing)) }

    Box(
        modifier.fillMaxWidth().height(height).semantics { contentDescription = description }
            .pointerInput(values) {
                fun at(x: Float) {
                    val i = ChartMath.indexAt(x, size.width.toFloat(), values.size)
                    if (i != touch) { touch = i; report(i) }
                }
                detectHorizontalDragGestures(
                    onDragStart = { at(it.x) },
                    onDragEnd = { touch = null; report(null) },
                    onDragCancel = { touch = null; report(null) },
                ) { change, _ -> change.consume(); at(change.position.x) }
            }
    ) {
        Canvas(Modifier.fillMaxWidth().height(height)) {
            if (values.size < 2) return@Canvas
            val (lo, hi) = ChartMath.bounds(values, baseline)
            val span = (hi - lo).takeIf { it > 0 } ?: 1.0
            val idx = ChartMath.thin(values)
            fun x(i: Int) = size.width * i / (values.size - 1)
            fun y(v: Double) = (size.height * (1 - (v - lo) / span)).toFloat()

            val path = Path()
            idx.forEachIndexed { k, i -> if (k == 0) path.moveTo(x(i), y(values[i])) else path.lineTo(x(i), y(values[i])) }
            val fill = Path().apply { addPath(path); lineTo(x(values.lastIndex), size.height); lineTo(0f, size.height); close() }

            clipRect(right = size.width * reveal.value) {
                drawPath(fill, Brush.verticalGradient(listOf(line.copy(alpha = 0.28f), line.copy(alpha = 0.0f))))
                drawPath(path, line, style = Stroke(width = 2.6.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
            if (baseline != null) {
                val by = y(baseline)
                drawLine(p.faint.copy(alpha = 0.6f), Offset(0f, by), Offset(size.width, by), 1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 8f)))
            }
            val t = touch
            if (t != null) {
                val tx = x(t); val ty = y(values[t])
                drawLine(p.muted.copy(alpha = 0.7f), Offset(tx, 0f), Offset(tx, size.height), 1.dp.toPx())
                drawCircle(line.copy(alpha = 0.25f), 12.dp.toPx(), Offset(tx, ty))
                drawCircle(line, 5.dp.toPx(), Offset(tx, ty))
            } else if (reveal.value >= 1f) {
                val lx = x(values.lastIndex); val ly = y(values.last())
                drawCircle(line.copy(alpha = 0.22f), 9.dp.toPx(), Offset(lx, ly))
                drawCircle(line, 4.dp.toPx(), Offset(lx, ly))
            }
        }
    }
}

/** A tiny line for lists (watchlist, movers). */
@Composable
fun Sparkline(values: List<Double>, modifier: Modifier, baseline: Double? = null) {
    val p = Pal
    val color = if ((values.lastOrNull() ?: 0.0) >= (baseline ?: values.firstOrNull() ?: 0.0)) p.up else p.down
    Canvas(modifier) {
        if (values.size < 2) return@Canvas
        val (lo, hi) = ChartMath.bounds(values, baseline)
        val span = (hi - lo).takeIf { it > 0 } ?: 1.0
        val path = Path()
        values.forEachIndexed { i, v ->
            val x = size.width * i / (values.size - 1)
            val y = (size.height * (1 - (v - lo) / span)).toFloat()
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        val fill = Path().apply { addPath(path); lineTo(size.width, size.height); lineTo(0f, size.height); close() }
        drawPath(fill, Brush.verticalGradient(listOf(color.copy(alpha = 0.22f), Color.Transparent)))
        drawPath(path, color, style = Stroke(width = 1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

/** Allocation as a ring of coloured arcs (Home → Portfolio mix). */
@Composable
fun Donut(parts: List<Pair<Double, Color>>, modifier: Modifier, thickness: Dp = 16.dp) {
    val reveal = remember { Animatable(0f) }
    LaunchedEffect(parts.size) { reveal.animateTo(1f, tween(800, easing = FastOutSlowInEasing)) }
    val track = Pal.cardHi
    Canvas(modifier) {
        val total = parts.sumOf { it.first }.takeIf { it > 0 } ?: return@Canvas
        val stroke = thickness.toPx()
        val inset = stroke / 2
        val arcSize = androidx.compose.ui.geometry.Size(size.minDimension - stroke, size.minDimension - stroke)
        val tl = Offset(inset, inset)
        drawArc(track, 0f, 360f, false, tl, arcSize, style = Stroke(stroke))
        var start = -90f
        for ((v, c) in parts) {
            val sweep = (v / total * 360f).toFloat() * reveal.value
            drawArc(c, start + 1.2f, (sweep - 2.4f).coerceAtLeast(0.5f), false, tl, arcSize, style = Stroke(stroke, cap = StrokeCap.Round))
            start += sweep
        }
    }
}

/**
 * The pro chart: candles (green when a bar closes up, red when down), volume bars along the bottom,
 * and optional 20- and 50-bar moving averages. Drag to read a bar, as on the line chart.
 */
@Composable
fun CandleChart(
    bars: List<Bar>,
    modifier: Modifier = Modifier,
    height: Dp = 260.dp,
    showVolume: Boolean = true,
    sma20: Boolean = false,
    sma50: Boolean = false,
    description: String = "Candlestick chart",
    onScrub: (Int?) -> Unit = {},
) {
    val height = Compact.chart(height, LocalCompact.current)
    val p = Pal
    val shown = if (bars.size > 160) bars.takeLast(160) else bars
    val offset = bars.size - shown.size
    var touch by remember { mutableStateOf<Int?>(null) }
    val report by rememberUpdatedState(onScrub)
    val closes = remember(bars) { bars.map { it.c } }
    val a20 = remember(bars, sma20) { if (sma20) ChartMath.sma(closes, 20).drop(offset) else emptyList() }
    val a50 = remember(bars, sma50) { if (sma50) ChartMath.sma(closes, 50).drop(offset) else emptyList() }
    val c20 = Color(0xFFF5B83D); val c50 = Color(0xFFA78BFA)
    Box(
        modifier.fillMaxWidth().height(height).semantics { contentDescription = description }
            .pointerInput(shown) {
                fun at(x: Float) {
                    val i = ChartMath.indexAt(x, size.width.toFloat(), shown.size)
                    if (i != touch) { touch = i; report(i + offset) }
                }
                detectHorizontalDragGestures(
                    onDragStart = { at(it.x) },
                    onDragEnd = { touch = null; report(null) },
                    onDragCancel = { touch = null; report(null) },
                ) { change, _ -> change.consume(); at(change.position.x) }
            }
    ) {
        Canvas(Modifier.fillMaxWidth().height(height)) {
            if (shown.isEmpty()) return@Canvas
            val volH = if (showVolume) size.height * 0.18f else 0f
            val priceH = size.height - volH - if (showVolume) 6.dp.toPx() else 0f
            val extra = (a20 + a50).filterNotNull()
            val lo0 = minOf(shown.minOf { it.l }, extra.minOrNull() ?: Double.MAX_VALUE)
            val hi0 = maxOf(shown.maxOf { it.h }, extra.maxOrNull() ?: -Double.MAX_VALUE)
            val pad = ((hi0 - lo0).takeIf { it > 0 } ?: 1.0) * 0.05
            val lo = lo0 - pad; val span = (hi0 + pad - lo).takeIf { it > 0 } ?: 1.0
            val slot = size.width / shown.size
            val body = (slot * 0.62f).coerceAtLeast(1f)
            fun cx(i: Int) = slot * i + slot / 2
            fun y(v: Double) = (priceH * (1 - (v - lo) / span)).toFloat()
            val vmax = shown.maxOf { it.v }.takeIf { it > 0 } ?: 1.0
            shown.forEachIndexed { i, b ->
                val col = if (b.c >= b.o) p.up else p.down
                val x = cx(i)
                drawLine(col, Offset(x, y(b.h)), Offset(x, y(b.l)), (1.dp.toPx()).coerceAtMost(body))
                val top = y(maxOf(b.o, b.c)); val bot = y(minOf(b.o, b.c))
                drawRect(col, Offset(x - body / 2, top), androidx.compose.ui.geometry.Size(body, (bot - top).coerceAtLeast(1f)))
                if (showVolume) {
                    val vh = (b.v / vmax * volH).toFloat()
                    drawRect(col.copy(alpha = 0.35f), Offset(x - body / 2, size.height - vh), androidx.compose.ui.geometry.Size(body, vh))
                }
            }
            for ((avg, c) in listOf(a20 to c20, a50 to c50)) {
                val path = Path(); var started = false
                avg.forEachIndexed { i, v -> if (v != null) { if (!started) { path.moveTo(cx(i), y(v)); started = true } else path.lineTo(cx(i), y(v)) } }
                if (started) drawPath(path, c, style = Stroke(width = 1.6.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
            touch?.let { t ->
                val x = cx(t)
                drawLine(p.muted.copy(alpha = 0.7f), Offset(x, 0f), Offset(x, size.height), 1.dp.toPx())
                drawLine(p.muted.copy(alpha = 0.5f), Offset(0f, y(shown[t].c)), Offset(size.width, y(shown[t].c)), 1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 8f)))
            }
        }
    }
}
