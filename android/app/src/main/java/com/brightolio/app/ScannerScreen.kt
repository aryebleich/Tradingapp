package com.brightolio.app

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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Radar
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
import org.json.JSONArray
import org.json.JSONObject

/** One row of a scan (POST /api/scanners/run, src/market/scanner.js). */
data class ScanRow(
    val symbol: String, val match: Boolean, val price: Double?, val rsi: Double?, val roc1m: Double?, val roc3m: Double?,
    val fromHigh: Double?, val above200: Boolean?, val golden: Boolean?, val patterns: List<String>, val reason: String?,
)

/** The scanner's filters and sorting, kept apart from the screen so they can be tested. */
object Scan {
    val UNIVERSES = listOf("mega" to "Mega caps", "nasdaq" to "Nasdaq leaders", "dow30" to "Dow 30", "etfs" to "ETFs", "crypto" to "Crypto")
    val FILTERS = listOf("all" to "All", "momentum" to "Strong month", "oversold" to "Oversold (RSI < 30)", "overbought" to "Overbought (RSI > 70)", "trend" to "Above 200-day", "golden" to "Golden cross", "near_high" to "Near 52-week high")
    val PATTERNS = listOf("bull_engulfing" to "Bullish engulfing", "hammer" to "Hammer", "morning_star" to "Morning star", "bear_engulfing" to "Bearish engulfing", "shooting_star" to "Shooting star", "doji" to "Doji")
    val SORTS = listOf("roc1m" to "1M change", "rsi" to "RSI", "fromHigh" to "From high")

    fun parse(a: JSONArray): List<ScanRow> = (0 until a.length()).mapNotNull { i ->
        val o = a.optJSONObject(i) ?: return@mapNotNull null
        fun d(k: String) = if (o.isNull(k) || !o.has(k)) null else o.optDouble(k).takeIf { !it.isNaN() }
        fun b(k: String) = if (o.isNull(k) || !o.has(k)) null else o.optBoolean(k)
        ScanRow(
            o.optString("symbol"), o.optBoolean("match"), d("price"), d("rsi14"), d("roc1m"), d("roc3m"), d("fromHighPct"), b("aboveSma200"), b("goldenCross"),
            o.optJSONArray("patterns")?.let { p -> (0 until p.length()).map { p.optString(it) } }.orEmpty(), o.optString("reason").ifBlank { null },
        )
    }

    fun keep(r: ScanRow, filter: String): Boolean = when (filter) {
        "momentum" -> (r.roc1m ?: -1.0) > 5
        "oversold" -> (r.rsi ?: 50.0) < 30
        "overbought" -> (r.rsi ?: 50.0) > 70
        "trend" -> r.above200 == true
        "golden" -> r.golden == true
        "near_high" -> (r.fromHigh ?: -100.0) > -5
        else -> true
    }

    fun sort(rows: List<ScanRow>, by: String): List<ScanRow> = when (by) {
        "rsi" -> rows.sortedByDescending { it.rsi ?: -1.0 }
        "fromHigh" -> rows.sortedByDescending { it.fromHigh ?: -1000.0 }
        else -> rows.sortedByDescending { it.roc1m ?: -1000.0 }
    }
}

/**
 * The market scanner: a list of stocks, funds or crypto checked against technical filters and
 * candlestick patterns on daily bars. Shows why each one matched, never a recommendation to buy.
 */
@Composable
fun ScannerScreen() {
    val app = LocalApp.current
    var universe by rememberSaveable { mutableStateOf("mega") }
    var filter by rememberSaveable { mutableStateOf("all") }
    var pattern by rememberSaveable { mutableStateOf<String?>(null) }
    var sort by rememberSaveable { mutableStateOf("roc1m") }
    val rows = rememberLoaded(universe, pattern) {
        val body = JSONObject().put("universe", universe).put("timeframe", "1Day").put("patterns", JSONArray().apply { pattern?.let { put(it) } })
        Scan.parse(Api.call("POST", "/scanners/run", body) as? JSONArray ?: JSONArray())
    }
    val shown = Scan.sort(rows.data.orEmpty().filter { (pattern == null || it.match) && it.price != null && Scan.keep(it, filter) }, sort)

    Column(Modifier.fillMaxSize()) {
        BackHeader("Scanner", onBack = { app.back() })
        LazyColumn(Modifier.fillMaxSize()) {
            item {
                Column(Modifier.padding(horizontal = 20.dp)) {
                    SoftButton("My panels: describe a list in your own words", Modifier.fillMaxWidth().padding(bottom = 8.dp)) { app.open(Screen.Panels) }
                    ChipRow(Scan.UNIVERSES, universe) { universe = it }
                    Spacer(Modifier.height(8.dp))
                    ChipRow(Scan.FILTERS, filter) { filter = it }
                    Spacer(Modifier.height(8.dp))
                    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Pill("Any pattern", pattern == null) { pattern = null }
                        for ((k, v) in Scan.PATTERNS) Pill(v, pattern == k) { pattern = if (pattern == k) null else k }
                    }
                    Spacer(Modifier.height(12.dp))
                    Text("Sort by", style = MaterialTheme.typography.labelMedium, color = Pal.muted, modifier = Modifier.padding(bottom = 6.dp))
                    Segmented(Scan.SORTS.map { it.first }, sort, { k -> Scan.SORTS.first { it.first == k }.second }, Modifier.fillMaxWidth()) { sort = it }
                    Spacer(Modifier.height(12.dp))
                    Text(if (rows.busy && rows.data == null) "Scanning…" else "${shown.size} match${if (shown.size == 1) "" else "es"}", style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(8.dp))
                }
            }
            when {
                rows.data == null && rows.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(6) } }
                rows.data == null -> item { Box(Modifier.padding(20.dp)) { Problem(rows.error ?: "", rows::refresh) } }
                shown.isEmpty() -> item { Box(Modifier.padding(20.dp)) { Empty(Icons.Outlined.Radar, "Nothing matches right now", "Try another list or filter. Scans use daily bars.") } }
                else -> items(shown, key = { it.symbol }) { r -> ScanRowView(r) { app.asset(r.symbol) } }
            }
            item {
                Text(
                    "Scans read daily prices and show what matched and why. They are not advice or a reason to buy. Past patterns don't predict future results.",
                    style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(20.dp).navigationBarsPadding(),
                )
            }
        }
    }
}

@Composable
private fun ChipRow(options: List<Pair<String, String>>, selected: String, onPick: (String) -> Unit) {
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for ((k, v) in options) Pill(v, selected == k) { onPick(k) }
    }
}

@Composable
private fun ScanRowView(r: ScanRow, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().pressable(scaleTo = 0.98f, label = r.symbol, onClick = onClick).padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        TickerBadge(r.symbol, 40.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(r.symbol, style = MaterialTheme.typography.titleMedium)
            val tags = buildList {
                r.rsi?.let { add("RSI ${it.toInt()}") }
                if (r.above200 == true) add("Above 200-day")
                if (r.golden == true) add("Golden cross")
                r.fromHigh?.let { add("${String.format(java.util.Locale.US, "%.1f", it)}% from high") }
            }
            Text(tags.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 1)
            if (r.patterns.isNotEmpty()) Row(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for (p in r.patterns.take(2)) Tag(Scan.PATTERNS.firstOrNull { it.first == p }?.second ?: p.replace('_', ' '), MaterialTheme.colorScheme.primary)
            }
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(Fmt.price(r.price), style = MaterialTheme.typography.titleMedium.merge(Num), fontWeight = FontWeight.SemiBold)
            Text("1M", style = MaterialTheme.typography.labelSmall, color = Pal.faint)
            ChangePill(r.roc1m)
        }
    }
}
