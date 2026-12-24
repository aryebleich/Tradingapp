package com.brightolio.app

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject
import java.time.LocalDate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Calendar & events (MOBILE-28), the website's #/calendar from GET /api/events/month: earnings (marked
 * when you own the stock), IPOs, dividends and splits (ex-dates), and market holidays and early closes
 * when an Alpaca account is connected. Tap a day for its list; tap an event to open the stock.
 */
object Events {
    enum class Kind(val label: String) { EarnHeld("Earnings, you own it"), Earn("Earnings"), Ipo("IPO"), Div("Dividend"), Split("Split or other") }
    data class Event(val date: String, val kind: Kind, val symbol: String, val title: String, val detail: String = "") {
        val text: String get() = if (detail.isBlank()) title else "$title $detail"
    }
    data class Day(val open: String, val close: String)
    data class Month(val ym: String, val events: Map<String, List<Event>>, val tradingDays: Map<String, Day>?, val enabled: Boolean, val error: String?)

    fun parse(o: JSONObject): Month {
        val held = o.optJSONArray("held")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty().toSet()
        val list = mutableListOf<Event>()
        o.optJSONArray("earnings")?.objects().orEmpty().forEach { e ->
            val s = e.optString("symbol"); val eps = e.num("epsEstimate")
            list += Event(e.optString("date"), if (s in held) Kind.EarnHeld else Kind.Earn, s, "$s earnings",
                listOfNotNull(e.optString("when").ifBlank { null }, eps?.let { "EPS est. " + String.format(Locale.US, "$%.2f", it) }).joinToString(" · "))
        }
        o.optJSONArray("ipos")?.objects().orEmpty().forEach { i ->
            val s = i.optString("symbol"); val name = i.optString("name").ifBlank { s }
            list += Event(i.optString("date"), Kind.Ipo, s, "IPO: $name" + (if (s.isNotBlank() && s != name) " ($s)" else ""),
                listOfNotNull(i.optString("exchange").ifBlank { null }?.let { "on $it" }, i.optString("price").ifBlank { null }?.let { "$$it" }).joinToString(" · "))
        }
        o.optJSONArray("actions")?.objects().orEmpty().forEach { a ->
            val t = a.optString("type"); val s = a.optString("symbol")
            list += Event(a.optString("date"), if (t.contains("div", true)) Kind.Div else Kind.Split, s, "$s ${t.lowercase()}", listOfNotNull(a.optString("detail").ifBlank { null }, "ex-date").joinToString(" · "))
        }
        val days = o.optJSONArray("tradingDays")?.objects()?.associate { it.optString("date") to Day(it.optString("open"), it.optString("close")) }
        return Month(o.optString("ym"), list.filter { it.date.length == 10 }.groupBy { it.date }.mapValues { (_, v) -> v.sortedBy { it.kind.ordinal } }, days, o.optBoolean("enabled", true), o.optString("error").ifBlank { null })
    }

    /** A weekday the market is closed, or an early close (before 4 PM New York time). */
    fun closed(m: Month, d: LocalDate) = m.tradingDays != null && d.dayOfWeek.value in 1..5 && m.tradingDays[d.toString()] == null
    fun early(m: Month, d: LocalDate) = m.tradingDays?.get(d.toString())?.close?.let { it.isNotBlank() && it < "16:00" } == true

    /** "13:00" as "1:00 PM". */
    fun clock(hhmm: String?): String = runCatching { java.time.LocalTime.parse(hhmm).format(DateTimeFormatter.ofPattern("h:mm a", Locale.US)) }.getOrDefault(hhmm.orEmpty())

    fun color(k: Kind): Color = when (k) {
        Kind.EarnHeld -> Color(0xFFF59E0B); Kind.Earn -> Color(0xFF60A5FA); Kind.Ipo -> Color(0xFFA78BFA); Kind.Div -> Color(0xFF34D399); Kind.Split -> Color(0xFF94A3B8)
    }
}

@Composable
fun CalendarScreen() {
    val app = LocalApp.current
    val today = LocalDate.now()
    var ym by rememberSaveable { mutableStateOf(YearMonth.from(today).toString()) }
    var picked by rememberSaveable { mutableStateOf(today.toString()) }
    val month = YearMonth.parse(ym)
    val d = rememberLoaded("events", ym) { Events.parse(Api.obj("/events/month?ym=$ym")) }
    fun go(k: Long) { val n = month.plusMonths(k); ym = n.toString(); picked = (if (YearMonth.from(today) == n) today else n.atDay(1)).toString() }

    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item { BackHeader("Calendar & events") { app.back() } }
            item {
                Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                    IconButton(onClick = { go(-1) }) { Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, "Previous month") }
                    Text(month.format(DateTimeFormatter.ofPattern("MMMM yyyy", Locale.US)), style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center, modifier = Modifier.weight(1f))
                    IconButton(onClick = { go(1) }) { Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, "Next month") }
                }
            }
            val m = d.data
            when {
                m == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(6) } }
                m == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                else -> {
                    if (!m.enabled) item { Banner("Earnings dates and IPOs are not available right now.", Pal.muted, Modifier.padding(horizontal = 20.dp)) }
                    else m.error?.let { e -> item { Banner(e, Pal.down, Modifier.padding(horizontal = 20.dp)) } }
                    item {
                        AnimatedContent(m, transitionSpec = { (fadeIn() + slideInHorizontally { it / 6 }) togetherWith (fadeOut() + slideOutHorizontally { -it / 6 }) }, label = "month") { mm ->
                            MonthGrid(mm, YearMonth.parse(mm.ym.ifBlank { ym }), today, picked) { picked = it.toString() }
                        }
                    }
                    item { Legend() }
                    val day = LocalDate.parse(picked)
                    item {
                        Text(day.format(DateTimeFormatter.ofPattern("EEEE, MMMM d", Locale.US)), style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(start = 20.dp, top = 8.dp))
                        val note = when { Events.closed(m, day) -> "The market is closed."; Events.early(m, day) -> "The market closes early, at ${Events.clock(m.tradingDays?.get(picked)?.close)} New York time."; else -> null }
                        note?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Color(0xFFF59E0B), modifier = Modifier.padding(horizontal = 20.dp, vertical = 2.dp)) }
                    }
                    val evs = m.events[picked].orEmpty()
                    if (evs.isEmpty()) item { Text("Nothing on this day.", style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp)) }
                    items(evs) { e ->
                        ListRow(e.title, listOf(e.detail, e.kind.label).filter { it.isNotBlank() }.joinToString(" · "), Modifier.padding(horizontal = 20.dp), leading = { Box(Modifier.size(10.dp).clip(CircleShape).background(Events.color(e.kind))) },
                            onClick = if (e.symbol.isNotBlank()) ({ app.asset(e.symbol) }) else null)
                    }
                    if (m.tradingDays == null) item { Text("Connect an Alpaca account to add market holidays, early closes, dividends and splits.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp)) }
                }
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }
}

@Composable
private fun MonthGrid(m: Events.Month, month: YearMonth, today: LocalDate, picked: String, onPick: (LocalDate) -> Unit) {
    val lead = month.atDay(1).dayOfWeek.value % 7 // Sunday first, as on the website
    val cells = List(lead) { null } + (1..month.lengthOfMonth()).map { month.atDay(it) }
    Column(Modifier.padding(horizontal = 14.dp)) {
        Row { for (w in listOf("S", "M", "T", "W", "T", "F", "S")) Text(w, style = MaterialTheme.typography.labelMedium, color = Pal.faint, textAlign = TextAlign.Center, modifier = Modifier.weight(1f)) }
        Spacer(Modifier.height(4.dp))
        for (week in cells.chunked(7)) Row {
            for (i in 0 until 7) {
                val day = week.getOrNull(i)
                Box(Modifier.weight(1f).aspectRatio(0.9f).padding(2.dp)) {
                    if (day != null) DayCell(m, day, day == today, day.toString() == picked) { onPick(day) }
                }
            }
        }
    }
}

@Composable
private fun DayCell(m: Events.Month, day: LocalDate, isToday: Boolean, selected: Boolean, onClick: () -> Unit) {
    val evs = m.events[day.toString()].orEmpty()
    val closed = Events.closed(m, day)
    val weekend = day.dayOfWeek.value >= 6
    val shape = RoundedCornerShape(12.dp)
    Column(
        Modifier.fillMaxSize().clip(shape)
            .background(if (selected) MaterialTheme.colorScheme.primary.copy(alpha = 0.25f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = if (weekend) 0.12f else 0.3f))
            .then(if (isToday) Modifier.border(1.5.dp, MaterialTheme.colorScheme.primary, shape) else Modifier)
            .pressable(scaleTo = 0.94f, label = day.toString(), onClick = onClick).padding(4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(day.dayOfMonth.toString(), fontSize = 13.sp, fontWeight = if (isToday) FontWeight.Bold else FontWeight.Medium, color = if (closed || weekend) Pal.faint else MaterialTheme.colorScheme.onSurface)
        Spacer(Modifier.weight(1f))
        if (closed) Text("Closed", fontSize = 8.sp, color = Color(0xFFF59E0B))
        else Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) { for (k in evs.map { it.kind }.distinct().take(4)) Box(Modifier.size(5.dp).clip(CircleShape).background(Events.color(k))) }
    }
}

@Composable
private fun Legend() {
    androidx.compose.foundation.layout.FlowRow(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        for (k in Events.Kind.entries) Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(Events.color(k))); Spacer(Modifier.width(6.dp))
            Text(k.label, style = MaterialTheme.typography.labelMedium, color = Pal.muted)
        }
    }
}
