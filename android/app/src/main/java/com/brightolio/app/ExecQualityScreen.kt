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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs

/**
 * X-08 in the app: how your orders filled (the website's pages/execquality.js, GET /api/exec/quality). Each fill against
 * the price you could expect when you sent it, a month at a time, with sums by broker, order type and time of day.
 * What the server could not measure stays empty, never estimated.
 */
object ExecQ {
    data class Sum(val name: String, val orders: Int, val measured: Int, val cost: Double?, val bps: Double?, val better: Int, val worse: Int, val ackMs: Long?, val fillMs: Long?)
    data class Fill(val at: Long, val symbol: String, val side: String, val venue: String, val type: String?, val price: Double, val expected: Double?, val from: String, val cents: Double?, val bps: Double?, val ackMs: Long?, val fillMs: Long?)
    data class Report(val month: String, val months: List<String>, val practice: Boolean, val total: Sum, val partial: Boolean, val groups: List<Pair<String, List<Sum>>>, val fills: List<Fill>)
    private fun JSONObject.d(k: String) = if (has(k) && !isNull(k)) optDouble(k).takeIf { !it.isNaN() } else null
    private fun JSONObject.l(k: String) = d(k)?.toLong()
    private fun sum(o: JSONObject, name: String = o.optString("name")) = Sum(name, o.optInt("orders"), o.optInt("measured"), o.d("cost"), o.d("bps"), o.optInt("better"), o.optInt("worse"), o.l("ackMs"), o.l("fillMs"))
    fun parse(o: JSONObject) = Report(
        o.optString("month"), o.optJSONArray("months")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty(), o.optBoolean("practice"),
        sum(o.optJSONObject("total") ?: JSONObject(), "All"), o.optBoolean("partial"),
        listOf("By broker" to "byBroker", "By order type" to "byType", "By time of day" to "byHour").map { (t, k) -> t to o.optJSONArray(k)?.objects().orEmpty().map { sum(it) } },
        o.optJSONArray("orders")?.objects().orEmpty().map {
            Fill(it.optLong("at"), it.optString("symbol"), it.optString("side"), it.optString("venue"), it.optString("type").takeUnless { t -> t.isBlank() || t == "null" },
                it.optDouble("price"), it.d("expected"), it.optString("from").takeUnless { t -> t.isBlank() || t == "null" } ?: it.optString("why"), it.d("cents"), it.d("bps"), it.l("ackMs"), it.l("fillMs"))
        })
    /** Positive means worse than expected (paid more, received less). */
    fun word(v: Double) = if (abs(v) < 0.005) "" else if (v < 0) " better" else " worse"
    fun money(v: Double?) = if (v == null) "-" else if (abs(v) < 0.005) "Same" else Fmt.money(abs(v)) + word(v)
    fun bps(v: Double?) = if (v == null) "-" else if (abs(v) < 0.005) "0 bps" else "%.2f bps%s".format(Locale.US, abs(v), word(v))
    fun dur(ms: Long?) = when { ms == null -> "-"; ms < 1000 -> "$ms ms"; ms < 60_000 -> "%.1f s".format(Locale.US, ms / 1e3); ms < 3_600_000 -> "${(ms / 60_000.0).roundToLongSafe()} min"; else -> "%.1f h".format(Locale.US, ms / 3.6e6) }
    private fun Double.roundToLongSafe() = Math.round(this)
    fun month(m: String) = runCatching { YearMonth.parse(m).format(DateTimeFormatter.ofPattern("MMMM yyyy", Locale.US)) }.getOrDefault(m)
    fun path(month: String?, practice: Boolean) = "/exec/quality?practice=${if (practice) 1 else 0}" + (month?.takeIf { Regex("^\\d{4}-\\d{2}$").matches(it) }?.let { "&month=$it" } ?: "")
}

@Composable
fun ExecQualityScreen() {
    val app = LocalApp.current
    var practice by rememberSaveable { mutableStateOf(app.account == "paper") }
    var month by rememberSaveable { mutableStateOf<String?>(null) }
    val d = rememberLoaded("execq", practice, month, app.version) { ExecQ.parse(Api.obj(ExecQ.path(month, practice))) }
    Column(Modifier.fillMaxSize()) {
        BackHeader("How your orders filled") { app.back() }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = 20.dp)) {
            Text("Each fill against the price you could expect when you sent the order, called slippage. \"Worse\" means you paid more or received less than that.",
                style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(bottom = 10.dp))
            Segmented(listOf(false, true), practice, { if (it) "Practice" else "Brokerage" }) { practice = it; month = null }
            val r = d.data
            when {
                r == null && d.error == null -> SkeletonRows(4)
                r == null -> Problem(d.error ?: "", d::refresh)
                else -> {
                    if (r.months.size > 1) Row(Modifier.padding(top = 10.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        for (m in r.months) Pill(ExecQ.month(m), m == r.month) { month = m }
                    }
                    val t = r.total
                    if (t.orders == 0) Text("No ${if (r.practice) "practice" else "brokerage"} orders filled in ${ExecQ.month(r.month)}.", color = Pal.muted, modifier = Modifier.padding(vertical = 16.dp))
                    else {
                        Glass(Modifier.padding(vertical = 10.dp).fillMaxWidth()) {
                            Text(ExecQ.month(r.month), style = MaterialTheme.typography.labelLarge, color = Pal.muted)
                            Row(Modifier.padding(top = 8.dp)) {
                                Stat("Orders filled", "${t.orders}", if (t.measured < t.orders) "${t.measured} measured" else null, Modifier.weight(1f))
                                Stat("Difference", if (t.measured > 0) ExecQ.money(t.cost) else "-", "${t.better} better, ${t.worse} worse", Modifier.weight(1f))
                            }
                            Row(Modifier.padding(top = 10.dp)) {
                                Stat("In basis points", ExecQ.bps(t.bps), "100 bps = 1%", Modifier.weight(1f))
                                Stat("Usual time to fill", ExecQ.dur(t.fillMs), "answered in ${ExecQ.dur(t.ackMs)}", Modifier.weight(1f))
                            }
                        }
                        for ((title, rows) in r.groups) if (rows.isNotEmpty()) Section(title, modifier = Modifier.padding(top = 8.dp)) {
                            for (g in rows) Row(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
                                Column(Modifier.weight(1f)) {
                                    Text(g.name, style = MaterialTheme.typography.bodyMedium)
                                    Text("${g.orders} orders · filled in ${ExecQ.dur(g.fillMs)}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                }
                                Column {
                                    Text(if (g.measured > 0) ExecQ.money(g.cost) else "-", style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.End, color = tone(g.cost), modifier = Modifier.align(androidx.compose.ui.Alignment.End))
                                    Text(ExecQ.bps(g.bps), style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.align(androidx.compose.ui.Alignment.End))
                                }
                            }
                        }
                        Section("Each fill (${r.fills.size}${if (t.orders > r.fills.size) " of ${t.orders}" else ""})", modifier = Modifier.padding(top = 8.dp)) {
                            for (f in r.fills) Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
                                Row {
                                    Text("${if (f.side == "sell") "Sell" else "Buy"} ${f.symbol}", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                                    Text(f.cents?.let { c -> if (abs(c) < 0.005) "Same" else "%.2f¢%s".format(Locale.US, abs(c), ExecQ.word(c)) } ?: "-", color = tone(f.cents), style = MaterialTheme.typography.bodyMedium)
                                }
                                Text("${Admin.date(f.at)} · ${f.venue}${f.type?.let { " · $it" } ?: ""}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                Text("Expected ${f.expected?.let { Fmt.price(it) } ?: "-"} (${f.from}) · got ${Fmt.price(f.price)} · answered ${ExecQ.dur(f.ackMs)}, filled ${ExecQ.dur(f.fillMs)}",
                                    style = MaterialTheme.typography.bodySmall, color = Pal.faint)
                            }
                        }
                    }
                    Text((if (r.practice) "Practice fills are simulated at the quote, so they say little about a real brokerage. " else "") +
                        "Times are the middle value, from our server's clock, so they include the trip to the broker; a limit order's time includes its wait for the price. Expected is the other side of the bid and ask, or the order's own limit or stop price." +
                        (if (r.partial) " Only the most recent orders were read." else ""),
                        style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(vertical = 12.dp))
                }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun tone(v: Double?) = when { v == null || abs(v) < 0.005 -> MaterialTheme.colorScheme.onSurface; v < 0 -> Pal.up; else -> Pal.down }

@Composable
private fun Stat(label: String, value: String, note: String?, modifier: Modifier) = Column(modifier) {
    Text(label, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
    Text(value, style = MaterialTheme.typography.titleMedium)
    if (note != null) Text(note, style = MaterialTheme.typography.bodySmall, color = Pal.faint)
}
