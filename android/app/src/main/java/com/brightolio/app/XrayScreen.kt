@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.PieChart
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONObject
import kotlin.math.abs

// ---------------- Portfolio X-ray (GET /api/portfolio-risk) ----------------

object Xray {
    data class Slice(val name: String, val pct: Double?)
    data class Fund(val symbol: String, val times: Double, val tracks: String, val value: Double?, val acts: Double?)
    data class Group(val name: String, val symbols: List<String>, val acts: Double?, val pct: Double?)
    data class Bench(val name: String, val returnPct: Double?, val maxDrawdownPct: Double?, val volatilityPct: Double?)
    data class Pair3(val a: String, val b: String, val corr: Double)
    data class Corr(val symbols: List<String>, val matrix: List<List<Double?>>, val average: Double?, val closest: Pair3?, val loosest: Pair3?, val skipped: List<String>)
    data class Scenario(val name: String, val loss: Double?, val pct: Double?)
    data class View(
        val equity: Double?, val loan: Double?, val holdings: Int, val kinds: List<Slice>, val sectors: List<Slice>, val warnings: List<String>,
        val beta: Double?, val volatility: Double?, val badDayPct: Double?, val worstDayPct: Double?,
        val net: Double?, val netPct: Double?, val funds: List<Fund>, val groups: List<Group>, val shorts: Int,
        val corr: Corr?, val benchDays: Int, val bench: List<Bench>, val scenarios: List<Scenario>,
    )

    private fun pair(o: JSONObject?) = o?.let { Pair3(it.optString("a"), it.optString("b"), it.optDouble("corr")) }

    fun parse(o: JSONObject): View {
        val r = o.optJSONObject("risk") ?: JSONObject()
        val x = o.optJSONObject("exposure") ?: JSONObject()
        val c = o.optJSONObject("correlations")
        val b = o.optJSONObject("benchmarks")
        val conc = o.optJSONObject("concentration") ?: JSONObject()
        fun slices(k: String) = o.optJSONArray(k)?.objects().orEmpty().map { Slice(it.optString("name"), it.num("pct")) }
        return View(
            o.num("equity"), o.num("loan"), o.optJSONArray("holdings")?.length() ?: 0, slices("byKind"), slices("bySector"),
            conc.optJSONArray("warnings")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty(),
            r.num("beta"), r.num("volatilityYearPct"), r.num("badDayPct"), r.num("worstDayPct"),
            x.num("net"), x.num("netPct"),
            x.optJSONArray("funds")?.objects().orEmpty().map { Fund(it.optString("symbol"), it.optDouble("times", 1.0), it.optString("tracks"), it.num("value"), it.num("acts")) },
            x.optJSONArray("groups")?.objects().orEmpty().map { g -> Group(g.optString("name"), g.optJSONArray("symbols")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty(), g.num("acts"), g.num("pct")) },
            o.optJSONArray("shorts")?.length() ?: 0,
            c?.let { cc ->
                val syms = cc.optJSONArray("symbols")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
                val m = cc.optJSONArray("matrix")
                Corr(syms, syms.indices.map { i -> syms.indices.map { j -> m?.optJSONArray(i)?.let { row -> if (row.isNull(j)) null else row.optDouble(j) } } },
                    cc.num("average"), pair(cc.optJSONObject("closest")), pair(cc.optJSONObject("loosest")),
                    cc.optJSONArray("skipped")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty())
            },
            b?.optInt("days") ?: 0,
            b?.optJSONArray("rows")?.objects().orEmpty().map { Bench(it.optString("name"), it.num("returnPct"), it.num("maxDrawdownPct"), it.num("volatilityPct")) },
            o.optJSONArray("scenarios")?.objects().orEmpty().map { Scenario(it.optString("name"), it.num("loss"), it.num("pct")) },
        )
    }

    /** How closely two holdings move together, in words. */
    fun together(c: Double?) = when {
        c == null -> "Not enough history"
        c >= 0.8 -> "Move almost as one"
        c >= 0.5 -> "Often move together"
        c >= 0.2 -> "Somewhat related"
        c > -0.2 -> "Mostly independent"
        else -> "Tend to move opposite"
    }

    /** A heatmap color: stronger blue for moving together, orange for moving opposite. */
    fun heat(c: Double?): Color = when {
        c == null -> Color(0x22FFFFFF)
        c >= 0 -> Color(0xFF3B82F6).copy(alpha = (0.15 + 0.85 * c.coerceAtMost(1.0)).toFloat())
        else -> Color(0xFFF59E0B).copy(alpha = (0.15 + 0.85 * abs(c).coerceAtMost(1.0)).toFloat())
    }

    /** A percent with no decimals, so the comparison table fits a phone: "+21%". */
    fun whole(p: Double?, sign: Boolean) = p?.let { (if (sign && it > 0) "+" else "") + "${Math.round(it)}%" } ?: "–"

    const val LEVERAGED_NOTE = "Leveraged and inverse funds are high risk. They aim for their multiple for one day only and reset daily, so over longer periods the result can be very different, and they can lose most of their value quickly."
}

@Composable
fun XrayScreen() {
    val app = LocalApp.current
    val d = rememberLoaded("xray", app.account, app.version) { Xray.parse(Api.obj("/portfolio-risk?account=${app.account}")) }
    val pad = Modifier.padding(horizontal = 20.dp)
    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { BackHeader("Portfolio X-ray") { app.back() } }
            val v = d.data
            when {
                v == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(6) } }
                v == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                v.holdings == 0 && v.shorts == 0 -> item { Column(Modifier.padding(20.dp)) { Empty(Icons.Outlined.PieChart, "Nothing to X-ray yet", "Buy something on ${app.accountName} and this page shows what you really own and how it could move.") } }
                else -> {
                    item {
                        Glass(pad.fillMaxWidth()) {
                            Text("What it acts like on a single day", style = MaterialTheme.typography.labelLarge, color = Pal.muted)
                            Text(if (app.hide) "••••" else Fmt.money(abs(v.net ?: 0.0)), style = MaterialTheme.typography.headlineMedium.merge(Num))
                            Text(when {
                                v.netPct == null -> "This account owes more than it holds."
                                (v.net ?: 0.0) < 0 -> "betting on falling prices: ${v.netPct.toInt()}% of the account's value."
                                else -> "${v.netPct.toInt()}% of the account's value. A 3x fund counts three times; shorts and inverse funds count against."
                            }, style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
                            FlowRow(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), maxItemsInEachRow = 2) {
                                Stat("Beta (vs market)", v.beta?.let { "%.2f".format(it) } ?: "–", Modifier.weight(1f))
                                Stat("Swing per year", v.volatility?.let { "${it.toInt()}%" } ?: "–", Modifier.weight(1f))
                                Stat("Bad day (1 in 20)", Fmt.pct(v.badDayPct), Modifier.weight(1f))
                                Stat("Worst day (1 yr)", Fmt.pct(v.worstDayPct), Modifier.weight(1f))
                            }
                        }
                    }
                    if (v.warnings.isNotEmpty()) item {
                        Column(pad, verticalArrangement = Arrangement.spacedBy(8.dp)) { for (w in v.warnings) Banner(w, Color(0xFFF59E0B)) }
                    }
                    if (v.groups.isNotEmpty()) item {
                        Section("What you really own", "Funds are looked through to the market they follow.", pad) {
                            for (g in v.groups.take(8)) Bar(g.name, g.pct, g.symbols.joinToString(", ").takeIf { it != g.name })
                        }
                    }
                    if (v.funds.isNotEmpty()) item {
                        Section("Leveraged and inverse funds", modifier = pad) {
                            for (f in v.funds) Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text("${f.symbol} · ${Fmt.qty(f.times)}x", style = MaterialTheme.typography.titleSmall)
                                    Text("Follows ${f.tracks}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                }
                                if (!app.hide) Column(horizontalAlignment = Alignment.End) {
                                    Text(Fmt.money(f.value), style = MaterialTheme.typography.bodyMedium.merge(Num))
                                    Text("acts like ${Fmt.money(f.acts)}", style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted)
                                }
                            }
                            Text(Xray.LEVERAGED_NOTE, style = MaterialTheme.typography.bodySmall, color = Pal.down, modifier = Modifier.padding(top = 6.dp))
                        }
                    }
                    if (v.kinds.isNotEmpty()) item {
                        Section("By kind", modifier = pad) { for (k in v.kinds) Bar(k.name, k.pct, null) }
                    }
                    v.corr?.let { c ->
                        item {
                            Section("Moves together", "Daily moves over the last year, largest holdings. 1 means they move as one; 0, no link.", pad) { Heatmap(c) }
                        }
                    }
                    if (v.bench.isNotEmpty()) item {
                        Section("Against simple choices", "Today's holdings as if held over the last ${v.benchDays} trading days. Past results don't predict future ones.", pad) {
                            Row(Modifier.fillMaxWidth().padding(bottom = 4.dp)) {
                                Text("", Modifier.weight(1.6f))
                                for (h in listOf("Return", "Worst fall", "Swing")) Text(h, Modifier.weight(1f), style = MaterialTheme.typography.labelMedium, color = Pal.muted, textAlign = TextAlign.End)
                            }
                            for (b in v.bench) Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(b.name, Modifier.weight(1.6f).padding(end = 6.dp), style = MaterialTheme.typography.bodyMedium)
                                Text(Xray.whole(b.returnPct, true), Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium.merge(Num), textAlign = TextAlign.End, color = if ((b.returnPct ?: 0.0) >= 0) Pal.up else Pal.down)
                                Text(Xray.whole(b.maxDrawdownPct, false), Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium.merge(Num), textAlign = TextAlign.End)
                                Text(b.volatilityPct?.let { "${it.toInt()}%" } ?: "–", Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium.merge(Num), textAlign = TextAlign.End)
                            }
                        }
                    }
                    if (v.scenarios.isNotEmpty()) item {
                        Section("If the market falls", "Estimated from each holding's beta. Real falls can be worse.", pad) {
                            for (s in v.scenarios) Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(s.name, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                                Text(if (app.hide) Fmt.pct(s.pct) else "${Fmt.signed(s.loss)} (${Fmt.pct(s.pct)})", style = MaterialTheme.typography.bodyMedium.merge(Num), color = Pal.down)
                            }
                        }
                    }
                }
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }
}

@Composable
private fun Stat(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier.clip(RoundedCornerShape(16.dp)).background(Pal.cardHi).padding(12.dp)) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = Pal.muted, maxLines = 1)
        Text(value, style = MaterialTheme.typography.titleSmall.merge(Num))
    }
}

@Composable
private fun Bar(name: String, pct: Double?, sub: String?) {
    Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(name, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f), maxLines = 1)
            Text(pct?.let { "${"%.1f".format(it)}%" } ?: "–", style = MaterialTheme.typography.bodyMedium.merge(Num))
        }
        Box(Modifier.padding(top = 4.dp).fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(Pal.cardHi)) {
            Box(Modifier.fillMaxWidth(((abs(pct ?: 0.0)) / 100).coerceIn(0.0, 1.0).toFloat()).height(6.dp).clip(RoundedCornerShape(3.dp)).background(if ((pct ?: 0.0) < 0) Pal.down else MaterialTheme.colorScheme.primary))
        }
        if (!sub.isNullOrBlank()) Text(sub, style = MaterialTheme.typography.bodySmall, color = Pal.faint, maxLines = 1)
    }
}

@Composable
private fun Heatmap(c: Xray.Corr) {
    val cell = 40.dp
    Row(Modifier.horizontalScroll(rememberScrollState())) {
        Column {
            Row { Spacer(Modifier.width(56.dp)); for (s in c.symbols) Text(s, Modifier.width(cell), style = MaterialTheme.typography.labelSmall, color = Pal.muted, textAlign = TextAlign.Center, maxLines = 1) }
            c.symbols.forEachIndexed { i, a ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(a, Modifier.width(56.dp), style = MaterialTheme.typography.labelSmall, maxLines = 1)
                    c.symbols.indices.forEach { j ->
                        val x = c.matrix.getOrNull(i)?.getOrNull(j)
                        Box(Modifier.size(cell).padding(2.dp).clip(RoundedCornerShape(6.dp)).background(if (i == j) Pal.cardHi else Xray.heat(x))
                            .semantics { contentDescription = if (i == j) a else "$a and ${c.symbols[j]}: ${Xray.together(x)}" }, contentAlignment = Alignment.Center) {
                            if (i != j && x != null) Text("%.1f".format(x), fontSize = 11.sp, style = Num)
                        }
                    }
                }
            }
        }
    }
    c.closest?.let { Text("Closest: ${it.a} and ${it.b} (${"%.2f".format(it.corr)}): ${Xray.together(it.corr).lowercase()}.", style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 10.dp)) }
    c.loosest?.let { Text("Loosest: ${it.a} and ${it.b} (${"%.2f".format(it.corr)}): ${Xray.together(it.corr).lowercase()}.", style = MaterialTheme.typography.bodySmall) }
    if (c.skipped.isNotEmpty()) Text("Not enough history: ${c.skipped.joinToString(", ")}.", style = MaterialTheme.typography.bodySmall, color = Pal.faint)
}
