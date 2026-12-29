package com.brightolio.app

import androidx.compose.foundation.Canvas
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
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * REPLAY-01 in the app: Market replay (the website's public/pages/marketreplay.js and replay-core.js, GET
 * /api/market-replay). A real past day plays bar by bar and the member practices with pretend money. Buys and sells
 * are counted on the phone only: no order is placed and nothing changes an account.
 */
object Replay {
    const val START = 10_000.0
    const val FROM = 5
    data class Bar(val t: Long, val o: Double, val h: Double, val l: Double, val c: Double)
    data class Day(val symbol: String, val day: String, val minutes: Int, val prevClose: Double?, val bars: List<Bar>, val mystery: Boolean)
    data class Fill(val i: Int, val buy: Boolean, val price: Double, val qty: Double, val pnl: Double? = null)
    data class Book(val cash: Double = START, val qty: Double = 0.0, val avg: Double = 0.0, val trades: List<Fill> = emptyList())
    data class Score(val value: Double, val pnl: Double, val pct: Double, val hold: Double, val buys: Int)

    private fun r2(v: Double) = Math.round(v * 100) / 100.0
    fun buy(s: Book, price: Double, share: Double, i: Int): Book {
        val usd = minOf(s.cash, s.cash * share); if (price <= 0 || usd < 1) return s
        val q = usd / price; val all = s.qty + q
        return Book(s.cash - usd, all, (s.avg * s.qty + usd) / all, s.trades + Fill(i, true, price, q))
    }
    fun sell(s: Book, price: Double, i: Int): Book {
        if (s.qty <= 0 || price <= 0) return s
        return Book(s.cash + s.qty * price, 0.0, 0.0, s.trades + Fill(i, false, price, s.qty, r2((price - s.avg) * s.qty)))
    }
    fun worth(s: Book, price: Double) = s.cash + s.qty * price
    fun score(s: Book, bars: List<Bar>, from: Int, i: Int): Score {
        val px = bars[i].c; val v = worth(s, px)
        return Score(r2(v), r2(v - START), r2((v / START - 1) * 100), r2((px / bars[from].c - 1) * 100), s.trades.count { it.buy })
    }
    /** The website's sentence after the day. */
    fun verdict(r: Score): String { val diff = r.pct - r.hold; return when {
        r.buys == 0 -> "You didn't buy. Staying out is a choice too."
        kotlin.math.abs(diff) < 0.05 -> "That is about the same as holding."
        diff > 0 -> "You did better than holding on this day. One day says little about skill; try several."
        else -> "Holding did better on this day. Look at where you bought and sold on the chart."
    } }

    fun parse(d: JSONObject) = Day(d.optString("symbol"), d.optString("day"), d.optInt("minutes", 5), d.num("prevClose"),
        d.optJSONArray("bars")?.objects().orEmpty().map { Bar(it.optLong("t"), it.num("o") ?: 0.0, it.num("h") ?: 0.0, it.num("l") ?: 0.0, it.num("c") ?: 0.0) }.filter { it.c > 0 },
        d.optBoolean("mystery"))

    private val NY = ZoneId.of("America/New_York")
    fun clock(t: Long): String = Instant.ofEpochMilli(t).atZone(NY).format(DateTimeFormatter.ofPattern("h:mm a", Locale.US))
    fun dayName(t: Long): String = Instant.ofEpochMilli(t).atZone(NY).format(DateTimeFormatter.ofPattern("EEE, MMM d, yyyy", Locale.US))
    /** The last weekday before today in New York (the server says if the market was closed). */
    fun pastDay(today: LocalDate = LocalDate.now(NY)): String { var d = today.minusDays(1); while (d.dayOfWeek.value >= 6) d = d.minusDays(1); return d.toString() }
    fun pct(v: Double) = (if (v > 0) "+" else "") + String.format(Locale.US, "%.2f", v) + "%"
    fun query(symbol: String, day: String) = "/market-replay?symbol=" + java.net.URLEncoder.encode(symbol, "UTF-8") + "&day=" + java.net.URLEncoder.encode(day, "UTF-8")
}

@Composable
fun ReplayScreen() {
    val app = LocalApp.current
    var symbol by remember { mutableStateOf("SPY") }
    var day by remember { mutableStateOf(Replay.pastDay()) }
    var data by remember { mutableStateOf<Replay.Day?>(null) }
    var round by remember { mutableIntStateOf(0) }
    val act = rememberAction()
    fun load(path: String) = act.run { data = Replay.parse(Api.obj(path)); round++; null }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Market replay") { app.back() }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
            Text("Trade a real past day, bar by bar, with pretend money.", color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp))
            Section("Pick a day", "Surprise me picks a well-known stock and a day, and hides both until the end.", Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Input(symbol, { symbol = it.uppercase().filter { c -> c.isLetterOrDigit() || c == '.' }.take(7) }, "Symbol", Modifier.weight(1f))
                    Input(day, { day = it.take(10) }, "Day (YYYY-MM-DD)", Modifier.weight(1.3f))
                }
                Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GradientButton("Load the day", Modifier.weight(1f), enabled = symbol.isNotBlank() && !act.busy) { load(Replay.query(symbol.trim(), day.trim())) }
                    SoftButton("Surprise me", Modifier.weight(1f), enabled = !act.busy) { load("/market-replay/surprise") }
                }
                ActionResult(act)
            }
            data?.let { d -> if (d.bars.size >= 2) androidx.compose.runtime.key(round) { Practice(d, onAgain = { data = d.copy(mystery = false); round++ }, onNew = { load("/market-replay/surprise") }) } }
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun Practice(d: Replay.Day, onAgain: () -> Unit, onNew: () -> Unit) {
    val last = d.bars.size - 1
    val from = minOf(Replay.FROM, last - 1)
    var i by remember { mutableIntStateOf(from) }
    var book by remember { mutableStateOf(Replay.Book()) }
    var playing by remember { mutableStateOf(false) }
    var speed by remember { mutableStateOf("Normal") }
    var done by remember { mutableStateOf(false) }
    LaunchedEffect(playing, speed) {
        while (playing && i < last) { delay(when (speed) { "Slow" -> 1200L; "Fast" -> 150L; else -> 500L }); i++ }
        playing = false
    }
    if (i >= last && !done) done = true
    val px = d.bars[i].c; val v = Replay.worth(book, px); val g = v - Replay.START
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
        Row {
            Column(Modifier.weight(1f)) {
                Text(if (d.mystery) "Mystery stock" else d.symbol, style = MaterialTheme.typography.titleLarge)
                Text(if (d.mystery) "a hidden day" else Replay.dayName(d.bars[0].t), color = Pal.muted, style = MaterialTheme.typography.bodySmall)
            }
            Text(Fmt.money(px), style = MaterialTheme.typography.titleLarge)
        }
        ReplayChart(d, i, book.trades, Modifier.fillMaxWidth().height(220.dp).padding(vertical = 8.dp))
        Text("${Replay.clock(d.bars[i].t + d.minutes * 60_000L)} New York time · bar ${i + 1} of ${last + 1}" + if (d.prevClose != null) " · dashed line: the close the day before" else "",
            style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        if (!done) {
            Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GradientButton(if (playing) "Pause" else "Play", Modifier.weight(1f)) { playing = !playing }
                SoftButton("Next bar", Modifier.weight(1f)) { playing = false; if (i < last) i++ }
            }
            Segmented(listOf("Slow", "Normal", "Fast"), speed, { it }, Modifier.padding(top = 8.dp)) { speed = it }
            Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SoftButton("Buy with half", Modifier.weight(1f), tint = Pal.up, enabled = book.cash >= 1) { book = Replay.buy(book, px, 0.5, i) }
                SoftButton("Buy with all", Modifier.weight(1f), tint = Pal.up, enabled = book.cash >= 1) { book = Replay.buy(book, px, 1.0, i) }
            }
            Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SoftButton("Sell all", Modifier.weight(1f), tint = Pal.down, enabled = book.qty > 0) { book = Replay.sell(book, px, i) }
                SoftButton("End the day", Modifier.weight(1f), tint = Pal.muted) { playing = false; i = last }
            }
        }
        Spacer(Modifier.height(10.dp))
        Stats(listOf(
            "Pretend account" to Fmt.money(v),
            "Gain or loss" to "${Fmt.money(g)} (${Replay.pct(g / 100)})",
            "You hold" to if (book.qty > 0) "${String.format(Locale.US, "%.2f", book.qty)} shares at ${Fmt.money(book.avg)}" else "Nothing",
        ))
        if (done) {
            val r = Replay.score(book, d.bars, from, last)
            Text(if (d.mystery) "It was ${d.symbol} on ${Replay.dayName(d.bars[0].t)}" else "The day is over", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(top = 10.dp))
            Text("You ended with ${Fmt.money(r.value)}, ${Replay.pct(r.pct)}. Buying at the start and holding would have made ${Replay.pct(r.hold)}.", modifier = Modifier.padding(top = 4.dp))
            Text(Replay.verdict(r), color = Pal.muted, modifier = Modifier.padding(top = 4.dp))
            Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SoftButton("Same day again", Modifier.weight(1f)) { onAgain() }
                SoftButton("Another surprise day", Modifier.weight(1f)) { onNew() }
            }
        }
        Text("You start with ${Fmt.money(Replay.START)} of pretend money. Buys and sells fill at the last price shown, without costs. Real orders fill at other prices. No order is placed and nothing here changes your accounts.",
            style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 10.dp))
    }
}

/** Candles up to bar i, with a triangle and a letter under each buy and over each sell (never color alone). */
@Composable
private fun ReplayChart(d: Replay.Day, i: Int, marks: List<Replay.Fill>, modifier: Modifier) {
    val tm = rememberTextMeasurer()
    val up = Pal.up; val down = Pal.down; val grid = Pal.card; val mu = Pal.muted; val ac = MaterialTheme.colorScheme.primary; val tx = MaterialTheme.colorScheme.onSurface
    Canvas(modifier.semantics { contentDescription = "Price chart of the replayed day, bar ${i + 1}" }) {
        val seen = d.bars.subList(0, i + 1); val slots = d.bars.size; val pr = 52.dp.toPx(); val step = (size.width - pr - 6) / slots; val bw = (step * 0.65f).coerceIn(1f, 12.dp.toPx())
        var lo = seen.minOf { it.l }; var hi = seen.maxOf { it.h }
        d.prevClose?.let { lo = minOf(lo, it); hi = maxOf(hi, it) }
        val pad = (hi - lo).takeIf { it > 0 } ?: (hi * 0.01); lo -= pad * 0.12; hi += pad * 0.12
        val h = size.height
        fun y(p: Double) = (10 + (hi - p) / (hi - lo) * (h - 34.dp.toPx())).toFloat()
        fun x(n: Int) = 4 + step * (n + 0.5f)
        val small = TextStyle(fontSize = 10.sp, color = mu)
        for (n in 0..4) { val p = lo + (hi - lo) * n / 4; drawLine(grid, Offset(0f, y(p)), Offset(size.width - pr, y(p)), 1f); drawText(tm, String.format(Locale.US, if (p < 10) "%.3f" else "%.2f", p), Offset(size.width - pr + 6, y(p) - 7), small) }
        d.prevClose?.let { drawLine(mu, Offset(0f, y(it)), Offset(size.width - pr, y(it)), 1f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f))) }
        seen.forEachIndexed { n, b ->
            val c = if (b.c >= b.o) up else down
            drawLine(c, Offset(x(n), y(b.h)), Offset(x(n), y(b.l)), 1.5f)
            val a = y(maxOf(b.o, b.c)); val z = y(minOf(b.o, b.c))
            drawRect(c, Offset(x(n) - bw / 2, a), Size(bw, maxOf(1f, z - a)))
        }
        for (m in marks) if (m.i <= i) {
            val b = d.bars[m.i]; val k = 7.dp.toPx(); val yy = if (m.buy) y(b.l) + 12.dp.toPx() else y(b.h) - 12.dp.toPx(); val dir = if (m.buy) k else -k
            drawPath(Path().apply { moveTo(x(m.i), yy - dir); lineTo(x(m.i) - 6.dp.toPx(), yy + dir * 0.6f); lineTo(x(m.i) + 6.dp.toPx(), yy + dir * 0.6f); close() }, ac)
            drawText(tm, if (m.buy) "B" else "S", Offset(x(m.i) - 4.dp.toPx(), (yy + dir * 1.4f - 7.dp.toPx()).coerceIn(0f, h - 14.dp.toPx())), TextStyle(fontSize = 10.sp, color = tx))
        }
    }
}
