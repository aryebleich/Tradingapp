package com.brightolio.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Taxes (MOBILE-28), the website's #/tax from GET /api/tax and /api/tax/books for the chosen account and
 * year: gains by term, wash sales, the estimated tax, the quarterly estimated payments, tax-loss
 * harvesting ideas and every realized sale. Planning estimates only, with the website's wording; the
 * forms (Form 8949 and Schedule D files, QuickBooks) stay on the website's page, linked at the end.
 */
object Tax {
    data class Sale(val symbol: String, val qty: Double, val acquired: String, val sold: String, val proceeds: Double, val cost: Double, val gain: Double, val longTerm: Boolean, val wash: Boolean)
    data class Idea(val symbol: String, val unrealized: Double, val note: String)
    data class Quarter(val q: Int, val due: String, val amount: Double)
    data class Report(
        val shortTerm: Double, val longTerm: Double, val wash: Double, val net: Double, val estimated: Double, val carryforward: Double,
        val bracket: Double, val ltRate: Double, val stateRate: Double, val ira: String?, val harvest: List<Idea>, val sales: List<Sale>, val quarters: List<Quarter>,
    )

    private val day = DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US)

    /** An ISO time or date as "Mar 4, 2026". */
    fun date(s: String): String = runCatching { Instant.parse(s).atZone(ZoneId.systemDefault()).toLocalDate().format(day) }
        .recoverCatching { LocalDate.parse(s.take(10)).format(day) }.getOrDefault(s)

    fun parse(t: JSONObject, books: JSONObject?) = Report(
        t.num("shortTerm") ?: 0.0, t.num("longTerm") ?: 0.0, t.num("washSaleDisallowed") ?: 0.0, t.num("net") ?: 0.0, t.num("estimatedTax") ?: 0.0, t.num("carryforward") ?: 0.0,
        t.num("bracket") ?: 0.0, t.num("ltRate") ?: 0.0, t.num("stateRate") ?: 0.0,
        t.optJSONObject("ira")?.let { i -> listOf("This account is marked as a ${i.optString("name")}.", i.optString("note")).filter { it.isNotBlank() }.joinToString(" ") }?.ifBlank { null },
        t.optJSONArray("harvest")?.objects().orEmpty().map { Idea(it.optString("symbol"), it.num("unrealized") ?: 0.0, it.optString("note")) },
        t.optJSONArray("rows")?.objects().orEmpty().map {
            Sale(it.optString("symbol"), it.num("qty") ?: 0.0, it.optString("acquired"), it.optString("sold"), it.num("proceeds") ?: 0.0, it.num("cost") ?: 0.0, it.num("gain") ?: 0.0, it.optBoolean("longTerm"), it.optBoolean("washSale"))
        },
        books?.optJSONArray("quarters")?.objects().orEmpty().map { Quarter(it.optInt("q"), it.optString("due"), it.num("estimatedTax") ?: 0.0) },
    )

    fun rate(v: Double, digits: Int = 0) = String.format(Locale.US, "%.${digits}f%%", v * 100)
}

@Composable
fun TaxScreen() {
    val app = LocalApp.current
    val thisYear = LocalDate.now().year
    var year by rememberSaveable { mutableIntStateOf(thisYear) }
    val d = rememberLoaded("tax", app.account, year, app.version) {
        val q = "account=${app.account}&year=$year"
        Tax.parse(Api.obj("/tax?$q"), runCatching { Api.obj("/tax/books?$q") }.getOrNull())
    }
    fun m(v: Double) = if (app.hide) "••••" else Fmt.money(v)
    val up = Pal.up; val down = Pal.down; val muted = Pal.muted
    fun tone(v: Double): Color = if (v > 0) up else if (v < 0) down else muted
    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { BackHeader("Taxes") { app.back() } }
            item {
                Column(Modifier.padding(horizontal = 20.dp)) {
                    Segmented((0..3).map { thisYear - it }, year, { it.toString() }) { year = it }
                    Text("Estimates for planning only (US federal plus a flat state rate, FIFO lots). Your broker's 1099-B is the official record; check with a tax professional.",
                        style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 10.dp))
                }
            }
            val r = d.data
            when {
                r == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(6) } }
                r == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                else -> {
                    r.ira?.let { item { Banner(it, MaterialTheme.colorScheme.primary, Modifier.padding(horizontal = 20.dp)) } }
                    item {
                        Glass(Modifier.padding(horizontal = 20.dp).fillMaxWidth()) {
                            Text("Estimated tax for $year", style = MaterialTheme.typography.labelLarge, color = Pal.muted)
                            Text(m(r.estimated), style = MaterialTheme.typography.displaySmall.merge(Num))
                            Spacer(Modifier.height(10.dp))
                            for ((k, v) in listOf("Short-term gains" to r.shortTerm, "Long-term gains" to r.longTerm, "Net" to r.net)) KV(k, m(v), tone(v))
                            KV("Wash-sale disallowed", m(r.wash), Pal.muted)
                            if (r.carryforward != 0.0) KV("Loss carryforward", m(r.carryforward), Pal.muted)
                            Text("Rates used: ordinary ${Tax.rate(r.bracket)}, long-term ${Tax.rate(r.ltRate)}, state ${Tax.rate(r.stateRate, 1)}. Change them in the website's Settings.",
                                style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 8.dp))
                        }
                    }
                    if (r.quarters.isNotEmpty()) item {
                        Section("Estimated tax payments (Form 1040-ES)", "Set aside so far, by due date. You may owe none if your withholding covers it.", Modifier.padding(horizontal = 20.dp)) {
                            for (x in r.quarters) KV("Q${x.q} · due ${Tax.date(x.due)}", m(x.amount), MaterialTheme.colorScheme.onSurface)
                        }
                    }
                    if (r.harvest.isNotEmpty()) item {
                        Section("Tax-loss harvesting ideas", modifier = Modifier.padding(horizontal = 20.dp)) {
                            for (h in r.harvest) ListRow(h.symbol, h.note, symbol = h.symbol, onClick = { app.asset(h.symbol) }) {
                                if (!app.hide) Text(Fmt.money(h.unrealized), style = MaterialTheme.typography.titleSmall.merge(Num), color = Pal.down)
                            }
                        }
                    }
                    item { SectionTitle("Realized sales", Modifier.padding(start = 20.dp, top = 4.dp)) }
                    if (r.sales.isEmpty()) item { Text("No sales in $year.", style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp)) }
                    items(r.sales) { s ->
                        ListRow(
                            "${s.symbol} · ${Fmt.qty(s.qty)}",
                            "${if (s.longTerm) "Long" else "Short"} term · sold ${Tax.date(s.sold)}" + if (s.wash) " · wash sale" else "",
                            Modifier.padding(horizontal = 20.dp), symbol = s.symbol, onClick = { app.asset(s.symbol) },
                        ) { if (!app.hide) Text(Fmt.signed(s.gain), style = MaterialTheme.typography.titleSmall.merge(Num), color = tone(s.gain)) }
                    }
                    item {
                        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            SoftButton("Tax autopilot", Modifier.fillMaxWidth()) { app.open(Screen.Web("/app#/tax/taxpilot")) }
                            SoftButton("Forms, monthly books and QuickBooks", Modifier.fillMaxWidth(), tint = Pal.muted) { app.open(Screen.Web("/app#/tax?web=1&year=$year")) }
                        }
                    }
                }
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }
}

@Composable
private fun KV(k: String, v: String, color: Color) {
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
        Text(k, style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.weight(1f))
        Text(v, style = MaterialTheme.typography.bodyMedium.merge(Num), color = color)
    }
}
