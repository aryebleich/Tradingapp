@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Category
import androidx.compose.material.icons.outlined.PersonSearch
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.net.URLEncoder
import java.text.NumberFormat
import java.util.Locale

data class Company(val symbol: String, val name: String, val price: Double?, val changePct: Double?)
data class Sector(val name: String, val about: String, val etf: String?, val etfChangePct: Double?, val companies: List<Company>)

data class InsiderTrade(
    val symbol: String, val insider: String, val role: String, val what: String, val plan: Boolean, val amended: Boolean,
    val shares: Double?, val price: Double?, val value: Double?, val date: String, val filed: String, val lag: Int?, val url: String?,
)

/** Parsing for Sectors (GET /api/market/categories) and Insider trades (GET /api/insiders), tested on the JVM. */
object Research {
    fun sectors(root: JSONObject): List<Sector> = root.optJSONArray("categories")?.objects()?.map { c ->
        Sector(
            c.optString("name"), c.optString("about"), c.optString("etf").takeIf { it.isNotBlank() && it != "null" }, c.num("etfChangePct"),
            c.optJSONArray("companies")?.objects()?.map { Company(it.optString("symbol"), it.optString("name"), it.num("price"), it.num("changePct")) }.orEmpty(),
        )
    }.orEmpty()

    fun insiders(root: JSONObject): List<InsiderTrade> = root.optJSONArray("rows")?.objects()?.map { r ->
        fun s(k: String) = r.optString(k).takeIf { it != "null" }.orEmpty()
        InsiderTrade(
            s("symbol"), s("insider"), s("role"), s("codeName").ifBlank { s("code") }, r.optBoolean("plan10b51"), r.optBoolean("amended"),
            r.num("shares"), r.num("price"), r.num("value"), s("date"), s("filed"), if (r.has("lag") && !r.isNull("lag")) r.optInt("lag") else null,
            s("url").takeIf { it.startsWith("https://") },
        )
    }.orEmpty()

    fun query(code: String, days: Int, cluster: Boolean, role: String): String =
        "code=$code&days=$days&cluster=${if (cluster) "1" else ""}&role=${URLEncoder.encode(role, "UTF-8")}&minValue="

    private val whole = NumberFormat.getCurrencyInstance(Locale.US).apply { maximumFractionDigits = 0 }
    fun value(v: Double?) = if (v == null || v == 0.0) "-" else whole.format(v)
}

/** Companies by sector: each sector's fund move today, and every company's price and move. Tap one to open it. */
@Composable
fun SectorsScreen() {
    val app = LocalApp.current
    val d = rememberLoaded("cats", everyMs = 60_000) { Api.obj("/market/categories") }
    val sectors = d.data?.let(Research::sectors).orEmpty()
    var pick by rememberSaveable { mutableStateOf("") }
    val cur = sectors.firstOrNull { it.name == pick } ?: sectors.firstOrNull()
    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding()) {
            item { BackHeader("Sectors") { app.back() } }
            when {
                d.data == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(6) } }
                d.data == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                cur == null -> item { Empty(Icons.Outlined.Category, "No companies right now", "Check back later.") }
                else -> {
                    item {
                        LazyRow(contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(sectors) { s -> Pill("${s.name} ${s.companies.size}", s == cur) { pick = s.name } }
                        }
                    }
                    item {
                        Glass(Modifier.padding(horizontal = 20.dp, vertical = 12.dp).fillMaxWidth()) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(cur.name, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                                if (cur.etf != null) Column(horizontalAlignment = Alignment.End) {
                                    Text("${cur.etf} today", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
                                    ChangePill(cur.etfChangePct)
                                }
                            }
                            if (cur.about.isNotBlank()) Text(cur.about, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
                        }
                    }
                    item {
                        Glass(Modifier.padding(horizontal = 20.dp).fillMaxWidth(), padding = 8.dp) {
                            for (c in cur.companies) ListRow(c.symbol, if (c.name == c.symbol) "" else c.name, Modifier.padding(horizontal = 10.dp), symbol = c.symbol, onClick = { app.asset(c.symbol) }) {
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(Fmt.price(c.price), style = MaterialTheme.typography.titleMedium.merge(Num))
                                    Spacer(Modifier.height(2.dp))
                                    ChangePill(c.changePct)
                                }
                            }
                        }
                    }
                    item {
                        Text((d.data?.optString("note").orEmpty() + " Information, not advice.").trim(), style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(20.dp))
                    }
                }
            }
        }
    }
}

/** Insider trades from Form 4 filings: open-market buys or sales, recent days, clusters; or one stock's filings. */
@Composable
fun InsidersScreen() {
    val app = LocalApp.current
    val ctx = LocalContext.current
    var code by rememberSaveable { mutableStateOf("P") }
    var days by rememberSaveable { mutableStateOf(30) }
    var cluster by rememberSaveable { mutableStateOf(false) }
    var symbol by rememberSaveable { mutableStateOf("") }
    var shown by rememberSaveable { mutableStateOf("") }
    val d = rememberLoaded("ins", code, days, cluster, shown) {
        if (shown.isNotBlank()) Api.obj("/insiders/" + URLEncoder.encode(shown, "UTF-8"))
        else Api.obj("/insiders?" + Research.query(code, days, cluster, ""))
    }
    val rows = d.data?.let(Research::insiders).orEmpty()
    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding()) {
            item { BackHeader("Insider trades") { app.back() } }
            item {
                Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("What company officers, directors and large owners bought and sold, from their Form 4 filings.", style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Input(symbol, { symbol = it.uppercase().filter { c -> c.isLetterOrDigit() || c == '.' }.take(8) }, "One stock", Modifier.weight(1f), hint = "AAPL")
                        SoftButton(if (shown.isNotBlank() && symbol == shown) "All" else "Show") { shown = if (symbol == shown) { symbol = ""; "" } else symbol }
                    }
                    if (shown.isBlank()) {
                        Segmented(listOf("P", "S"), code, { if (it == "P") "Buys" else "Sales" }) { code = it }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            for (n in listOf(7, 30, 90)) Pill("$n days", days == n, Modifier.weight(1f)) { days = n }
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text("Clusters only", style = MaterialTheme.typography.bodyLarge)
                                Text("2 or more insiders within 14 days", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                            }
                            Switch(cluster, { cluster = it })
                        }
                    }
                }
            }
            when {
                d.data == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(6) } }
                d.data == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                rows.isEmpty() -> item {
                    Empty(Icons.Outlined.PersonSearch, "No filings match yet", d.data?.optString("reason")?.takeIf { it.isNotBlank() && it != "null" } ?: "The list fills from SEC EDGAR every 30 minutes.")
                }
                else -> {
                    if (shown.isNotBlank()) item { SectionTitle(d.data?.optString("issuer")?.takeIf { it.isNotBlank() && it != "null" } ?: shown, Modifier.padding(horizontal = 20.dp).padding(top = 12.dp)) }
                    items(rows.size) { i ->
                        val r = rows[i]
                        Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth(), onClick = { r.url?.let { openWeb(ctx, it) } }) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                if (r.symbol.isNotBlank()) { TickerBadge(r.symbol, 40.dp); Spacer(Modifier.width(12.dp)) }
                                Column(Modifier.weight(1f)) {
                                    Text(r.insider, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(listOf(r.symbol, r.role).filter { it.isNotBlank() }.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(Research.value(r.value), style = MaterialTheme.typography.titleMedium.merge(Num))
                                    Text(r.what, style = MaterialTheme.typography.labelMedium, color = if (r.what.contains("Sale", true)) Pal.down else Pal.up)
                                }
                            }
                            Spacer(Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    "${r.shares?.let { NumberFormat.getIntegerInstance(Locale.US).format(it) } ?: "-"} sh" + (r.price?.let { " at ${Fmt.price(it)}" } ?: "") + " · traded ${r.date.ifBlank { "-" }} · filed ${r.filed.ifBlank { "-" }}" + (r.lag?.let { " ($it d later)" } ?: ""),
                                    style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.weight(1f),
                                )
                                if (r.plan) Tag("10b5-1 plan", Pal.muted)
                            }
                        }
                    }
                }
            }
            item {
                Text(
                    (d.data?.optString("note")?.takeIf { it != "null" }.orEmpty() + " Grants, option exercises and shares withheld for tax are left out. Tap a trade to open its filing. Not advice.").trim(),
                    style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(20.dp),
                )
            }
        }
    }
}
