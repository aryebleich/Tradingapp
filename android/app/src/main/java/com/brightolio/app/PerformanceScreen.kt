@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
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

/** Performance (GET /api/insights) and the trade journal (GET/PUT /api/insights/journal), from the member's own fills. */
object Perf {
    data class Stats(val trades: Int, val winRate: Double?, val avgWin: Double?, val avgLoss: Double?, val profitFactor: Double?, val expectancy: Double?, val avgHoldDays: Double?)
    data class Bucket(val key: String, val trades: Int, val pnl: Double, val winRate: Double?)
    data class Symbol(val symbol: String, val realized: Double, val unrealized: Double, val total: Double)
    data class View(val twr: List<Double>, val total: Double?, val annualized: Double?, val stats: Stats, val weekdays: List<Bucket>, val symbols: List<Symbol>)
    data class Trip(
        val symbol: String, val pnl: Double, val pnlPct: Double?, val holdDays: Double?, val closedAt: Long?, val exitFill: Int,
        val whyIn: String, val note: String, val tags: String, val mood: String,
    )
    data class Journal(val trips: List<Trip>, val moods: List<String>)

    fun parse(o: JSONObject): View {
        val t = o.optJSONObject("twr") ?: JSONObject()
        val s = o.optJSONObject("stats") ?: JSONObject()
        return View(
            t.optJSONArray("series")?.objects().orEmpty().mapNotNull { it.num("twr") }, t.num("total"), t.num("annualized"),
            Stats(s.optInt("trades"), s.num("winRate"), s.num("avgWin"), s.num("avgLoss"), s.num("profitFactor"), s.num("expectancy"), s.num("avgHoldDays")),
            s.optJSONArray("byWeekday")?.objects().orEmpty().map { Bucket(it.optString("key"), it.optInt("trades"), it.num("pnl") ?: 0.0, it.num("winRate")) },
            o.optJSONArray("bySymbol")?.objects().orEmpty().map { Symbol(it.optString("symbol"), it.num("realized") ?: 0.0, it.num("unrealized") ?: 0.0, it.num("total") ?: 0.0) },
        )
    }

    fun journal(o: JSONObject) = Journal(
        o.optJSONArray("trips")?.objects().orEmpty().map {
            Trip(it.optString("symbol"), it.num("pnl") ?: 0.0, it.num("pnlPct"), it.num("holdDays"), Parse.time(it.opt("closedAt")).takeIf { t -> t > 0 }, it.optInt("exitFill"),
                it.optString("whyIn"), it.optString("note"), it.optString("tags"), it.optString("mood"))
        },
        o.optJSONArray("moods")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty(),
    )

    fun noteBody(note: String, tags: String, mood: String): JSONObject = JSONObject().put("note", note.trim()).put("tags", tags.trim()).put("mood", mood)

    /** "1.4" or "-" when there are no losing trades to divide by. */
    fun factor(v: Double?) = v?.let { String.format(java.util.Locale.US, "%.2f", it) } ?: "-"
    fun hold(d: Double?) = when { d == null -> "-"; d < 1 -> "${(d * 24).toInt().coerceAtLeast(1)} h"; else -> String.format(java.util.Locale.US, "%.1f days", d) }
}

private enum class PerfTab(val label: String) { Results("Results"), Journal("Journal") }

@Composable
fun PerformanceScreen() {
    val app = LocalApp.current
    var tab by rememberSaveable { mutableStateOf(PerfTab.Results) }
    val d = rememberLoaded("perf", app.account, app.version) { Perf.parse(Api.obj("/insights?account=${app.account}")) }
    val j = rememberLoaded("journal", app.account, app.version) { Perf.journal(Api.obj("/insights/journal?account=${app.account}")) }
    var editing by remember { mutableStateOf<Perf.Trip?>(null) }
    PullToRefreshBox(isRefreshing = (d.busy && d.data != null) || (j.busy && j.data != null), onRefresh = { d.refresh(); j.refresh() }, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { BackHeader("Performance") { app.back() } }
            item {
                Column(Modifier.padding(horizontal = 20.dp)) {
                    Text("${app.accountName} · your own trades, before taxes", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                    Spacer(Modifier.height(10.dp))
                    Segmented(PerfTab.entries, tab, { it.label }) { tab = it }
                }
            }
            when (tab) {
                PerfTab.Results -> {
                    val v = d.data
                    when {
                        v == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(5) } }
                        v == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                        else -> {
                            item { Growth(v, app.hide) }
                            item { StatsGrid(v.stats, app.hide) }
                            if (v.weekdays.isNotEmpty()) item { Weekdays(v.weekdays, app.hide) }
                            if (v.symbols.isNotEmpty() && !app.hide) item { Symbols(v.symbols) { app.asset(it) } }
                            item {
                                Row(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    SoftButton("Weekly review", Modifier.weight(1f)) { app.open(Screen.Coach) }
                                    SoftButton("Why it traded", Modifier.weight(1f)) { app.open(Screen.Why) }
                                }
                            }
                        }
                    }
                }
                PerfTab.Journal -> {
                    val x = j.data
                    when {
                        x == null && j.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(5) } }
                        x == null -> item { Column(Modifier.padding(20.dp)) { Problem(j.error ?: "", j::refresh) } }
                        x.trips.isEmpty() -> item { Empty(Icons.Outlined.EditNote, "No closed trades yet", "Each trade you close shows here. Add a note, tags and your mood to learn from it later.") }
                        else -> items(x.trips.take(100), key = { it.exitFill }) { t -> TripRow(t, app.hide) { editing = t } }
                    }
                }
            }
            item { Spacer(Modifier.padding(bottom = 24.dp)) }
        }
    }
    editing?.let { t -> NoteDialog(t, j.data?.moods.orEmpty(), onDismiss = { editing = null }) { editing = null; j.refresh() } }
}

@Composable
private fun Growth(v: Perf.View, hide: Boolean) {
    Glass(Modifier.padding(horizontal = 20.dp).fillMaxWidth()) {
        Text("Time-weighted return", style = MaterialTheme.typography.labelLarge, color = Pal.muted)
        Text(if (hide) "••••" else Fmt.pct(v.total).ifBlank { "-" }, style = MaterialTheme.typography.headlineMedium.merge(Num), color = if ((v.total ?: 0.0) >= 0) Pal.up else Pal.down)
        Text(
            v.annualized?.let { "About ${Fmt.pct(it)} a year at this pace. Deposits and withdrawals are left out." } ?: "Deposits and withdrawals are left out.",
            style = MaterialTheme.typography.bodySmall, color = Pal.muted,
        )
        if (v.twr.size >= 2 && !hide) TouchChart(v.twr, Modifier.padding(top = 12.dp), height = 160.dp, baseline = 0.0, description = "Return over time")
    }
}

@Composable
private fun StatsGrid(s: Perf.Stats, hide: Boolean) {
    Section("Closed trades", if (s.trades == 0) "Stats show once you close a trade." else null, Modifier.padding(horizontal = 20.dp)) {
        if (s.trades > 0) FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), maxItemsInEachRow = 2) {
            val m: (Double?) -> String = { if (hide) "••••" else Fmt.signed(it) }
            Cell("Trades", "${s.trades}", Modifier.weight(1f))
            Cell("Gained", s.winRate?.let { "${it.toInt()}%" } ?: "-", Modifier.weight(1f))
            Cell("Average gain", m(s.avgWin), Modifier.weight(1f))
            Cell("Average loss", m(s.avgLoss), Modifier.weight(1f))
            Cell("Profit factor", Perf.factor(s.profitFactor), Modifier.weight(1f))
            Cell("Average hold", Perf.hold(s.avgHoldDays), Modifier.weight(1f))
        }
    }
}

@Composable
private fun Cell(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier.clip(RoundedCornerShape(16.dp)).background(Pal.cardHi).padding(12.dp)) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = Pal.muted)
        Text(value, style = MaterialTheme.typography.titleMedium.merge(Num))
    }
}

@Composable
private fun Weekdays(list: List<Perf.Bucket>, hide: Boolean) {
    val max = list.maxOf { kotlin.math.abs(it.pnl) }.coerceAtLeast(1.0)
    Section("By weekday", "Results by the day a trade closed. A few trades can be chance.", Modifier.padding(horizontal = 20.dp)) {
        Row(Modifier.fillMaxWidth().height(120.dp).padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
            for (b in list) Column(Modifier.weight(1f).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Bottom) {
                val h = (kotlin.math.abs(b.pnl) / max).toFloat().coerceIn(0.06f, 1f)
                Box(Modifier.fillMaxWidth().fillMaxHeight(h * 0.8f).clip(RoundedCornerShape(8.dp)).background(if (b.pnl >= 0) Pal.up else Pal.down))
                Text(b.key.take(3), style = MaterialTheme.typography.labelSmall, color = Pal.muted, modifier = Modifier.padding(top = 4.dp))
            }
        }
        if (!hide) Text(list.joinToString(" · ") { "${it.key.take(3)} ${Fmt.signed(it.pnl)}" }, style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
    }
}

@Composable
private fun Symbols(list: List<Perf.Symbol>, onOpen: (String) -> Unit) {
    Section("By symbol", "Realized plus open gains and losses.", Modifier.padding(horizontal = 20.dp)) {
        val shown = (list.take(4) + list.takeLast(3)).distinctBy { it.symbol }
        for (s in shown) Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).pressable(scaleTo = 0.98f, label = s.symbol) { onOpen(s.symbol) }.padding(vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TickerBadge(s.symbol, 34.dp)
            Spacer(Modifier.width(10.dp))
            Text(s.symbol, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
            Text(Fmt.signed(s.total), style = MaterialTheme.typography.titleSmall.merge(Num), color = if (s.total >= 0) Pal.up else Pal.down)
        }
    }
}

@Composable
private fun TripRow(t: Perf.Trip, hide: Boolean, onEdit: () -> Unit) {
    Glass(Modifier.padding(horizontal = 20.dp).fillMaxWidth(), padding = 14.dp, onClick = onEdit) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            TickerBadge(t.symbol, 38.dp)
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(t.symbol, style = MaterialTheme.typography.titleSmall)
                Text("Held ${Perf.hold(t.holdDays)} · closed ${Fmt.ago(t.closedAt)}", style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 1)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(if (hide) "••••" else Fmt.signed(t.pnl), style = MaterialTheme.typography.titleSmall.merge(Num), color = if (t.pnl >= 0) Pal.up else Pal.down)
                t.pnlPct?.let { Text(Fmt.pct(it), style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted) }
            }
        }
        if (t.whyIn.isNotBlank()) Text("Why: ${t.whyIn}", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 8.dp), maxLines = 2)
        if (t.note.isNotBlank()) Text(t.note, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 6.dp), maxLines = 3)
        val tags = t.tags.split(',').map { it.trim() }.filter { it.isNotBlank() }
        if (tags.isNotEmpty() || t.mood.isNotBlank()) FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            if (t.mood.isNotBlank()) Tag(t.mood, MaterialTheme.colorScheme.secondary)
            for (g in tags) Tag(g, Pal.muted)
        }
        if (t.note.isBlank() && tags.isEmpty() && t.mood.isBlank()) Text("Tap to add a note", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(top = 8.dp))
    }
}

@Composable
private fun NoteDialog(t: Perf.Trip, moods: List<String>, onDismiss: () -> Unit, onSaved: () -> Unit) {
    var note by remember { mutableStateOf(t.note) }
    var tags by remember { mutableStateOf(t.tags) }
    var mood by remember { mutableStateOf(t.mood) }
    val act = rememberAction()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("${t.symbol} trade") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Input(note, { note = it }, "What happened, what you learned")
                Input(tags, { tags = it }, "Tags", hint = "breakout, earnings")
                Text("Mood", style = MaterialTheme.typography.labelLarge, color = Pal.muted)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (m in moods) Pill(m, m == mood) { mood = if (mood == m) "" else m }
                }
                ActionResult(act)
            }
        },
        confirmButton = {
            TextButton(enabled = !act.busy, onClick = { act.run { Api.call("PUT", "/insights/journal/${t.exitFill}", Perf.noteBody(note, tags, mood)); onSaved(); null } }) { Text("Save") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}
