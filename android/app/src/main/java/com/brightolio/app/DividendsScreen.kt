package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material.icons.outlined.Savings
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONObject

/**
 * Dividends & income (MOBILE-28), the website's #/wealth/dividends from GET /api/income: what the
 * account's holdings pay in a year, the yield, a 12-month forecast by month, the announced dividends
 * coming up, and each holding's safety score. The reminder switch is the website's (PUT /api/income/reminders).
 */
object Income {
    data class Safety(val score: Int, val label: String)
    data class Holding(val symbol: String, val qty: Double, val dps: Double?, val yieldPct: Double?, val income: Double, val nextEx: String?, val safety: Safety?)
    data class Month(val month: String, val income: Double, val from: String)
    data class Coming(val ex: String, val paid: String?, val symbol: String, val rate: Double?, val amount: Double?)
    data class Report(
        val total: Double, val yieldOnValue: Double?, val drip: Boolean, val reminders: Boolean, val rows: List<Holding>, val monthly: List<Month>,
        val calendar: List<Coming>, val calendarNote: String, val note: String,
    ) { val paying: Int get() = rows.count { (it.dps ?: 0.0) > 0 } }

    fun parse(o: JSONObject) = Report(
        o.num("total") ?: 0.0, o.num("yieldOnValue"), o.optBoolean("drip"), o.optBoolean("reminders"),
        o.optJSONArray("rows")?.objects().orEmpty().map { r ->
            Holding(r.optString("symbol"), r.num("qty") ?: 0.0, r.num("dps"), r.num("yieldPct"), r.num("income") ?: 0.0, str(r, "nextEx").ifBlank { null },
                r.optJSONObject("safety")?.let { Safety(it.optInt("score"), it.optString("label")) })
        },
        o.optJSONArray("monthly")?.objects().orEmpty().map { m ->
            Month(m.optString("month"), m.num("income") ?: 0.0, m.optJSONArray("items")?.objects().orEmpty().joinToString(", ") { it.optString("symbol") })
        },
        o.optJSONArray("calendar")?.objects().orEmpty().map { c -> Coming(c.optString("ex_date"), str(c, "payable_date").ifBlank { null }, c.optString("symbol"), c.num("rate"), c.num("amount")) },
        plain(str(o, "calendarNote")), listOf(str(o, "source").let { if (it.isBlank()) "" else "Source of payments: $it." }, plain(str(o, "note"))).filter { it.isNotBlank() }.joinToString(" "),
    )

    /** "2027-01-08" as "Jan 8". */
    fun day(iso: String): String = runCatching { java.time.LocalDate.parse(iso).format(java.time.format.DateTimeFormatter.ofPattern("MMM d", java.util.Locale.US)) }.getOrDefault(iso)

    fun yld(v: Double) = String.format(java.util.Locale.US, "%.2f%%", v)

    /** A text field that may be JSON null; a note about the server's setup becomes one plain sentence, as on the website. */
    fun str(o: JSONObject, k: String) = if (o.isNull(k)) "" else o.optString(k)
    fun plain(note: String) = if (Regex("on (this|the) server|Admin\\s*→|[A-Z]{3,}_(KEY|SECRET|TOKEN)").containsMatchIn(note)) "Upcoming dates are not available right now." else note

    fun safetyColor(s: Safety) = when { s.score >= 70 -> Color(0xFF34D399); s.score >= 45 -> Color(0xFFF59E0B); else -> Color(0xFFF87171) }
}

@Composable
fun DividendsScreen() {
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    val d = rememberLoaded("income", app.account, app.version) { Income.parse(Api.obj("/income?account=${app.account}")) }
    var remind by remember(d.data) { mutableStateOf(d.data?.reminders ?: false) }
    var err by remember { mutableStateOf<String?>(null) }
    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { BackHeader("Dividends & income") { app.back() } }
            val r = d.data
            when {
                r == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(6) } }
                r == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                r.rows.isEmpty() -> item { Empty(Icons.Outlined.Savings, "Nothing held yet", "When ${app.accountName} holds stocks or funds that pay dividends, their yearly income shows here.") }
                else -> {
                    item {
                        Glass(Modifier.padding(horizontal = 20.dp).fillMaxWidth()) {
                            Text("Yearly income, expected", style = MaterialTheme.typography.labelLarge, color = Pal.muted)
                            Text(if (app.hide) "••••" else Fmt.money(r.total), style = MaterialTheme.typography.displaySmall.merge(Num))
                            Text(
                                listOfNotNull(r.yieldOnValue?.let { "Yield ${Income.yld(it)}" }, "${r.paying} of ${r.rows.size} holdings pay", "Reinvesting ${if (r.drip) "on" else "off"}").joinToString(" · "),
                                style = MaterialTheme.typography.bodyMedium, color = Pal.muted,
                            )
                            Row(Modifier.fillMaxWidth().padding(top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text("Remind me the day before a holding goes ex-dividend or reports earnings", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                                Switch(remind, { on ->
                                    remind = on; err = null
                                    scope.launch { runCatching { Api.call("PUT", "/income/reminders", JSONObject().put("on", on)) }.onFailure { remind = !on; err = it.message } }
                                })
                            }
                            err?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Pal.down) }
                        }
                    }
                    if (r.monthly.isNotEmpty()) item {
                        Section("Income by month, next 12 months", modifier = Modifier.padding(horizontal = 20.dp)) { MonthBars(r.monthly, app.hide) }
                    }
                    item {
                        Section("Coming up", modifier = Modifier.padding(horizontal = 20.dp)) {
                            if (r.calendar.isEmpty()) Text(r.calendarNote.ifBlank { "No announced dividends in the next four months." }, style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
                            for (c in r.calendar) ListRow(
                                c.symbol + (c.rate?.let { " · ${Fmt.price(it)}/sh" } ?: ""), "Ex ${Income.day(c.ex)}" + (c.paid?.let { " · paid ${Income.day(it)}" } ?: ""), symbol = c.symbol, onClick = { app.asset(c.symbol) },
                            ) { if (!app.hide) c.amount?.let { Text(Fmt.money(it), style = MaterialTheme.typography.titleSmall.merge(Num), color = Pal.up) } }
                        }
                    }
                    item { SectionTitle("Your holdings", Modifier.padding(start = 20.dp, top = 4.dp)) }
                    items(r.rows.sortedByDescending { it.income }, key = { it.symbol }) { h ->
                        ListRow(
                            h.symbol,
                            listOfNotNull(h.dps?.let { "${Fmt.price(it)} a year a share" } ?: "No dividend", h.yieldPct?.let { "yield ${Income.yld(it)}" }, h.nextEx?.let { "ex ${Income.day(it)}" }).joinToString(" · "),
                            Modifier.padding(horizontal = 20.dp), symbol = h.symbol, onClick = { app.asset(h.symbol) },
                        ) {
                            Column(horizontalAlignment = Alignment.End) {
                                if (!app.hide) Text(Fmt.money(h.income), style = MaterialTheme.typography.titleSmall.merge(Num))
                                h.safety?.let { Tag("${it.score} · ${it.label}", Income.safetyColor(it)) }
                            }
                        }
                    }
                    item { Text("Safety score: payout ratio, free cash flow cover, years of increases, debt and profit, from SEC annual reports. ${r.note}", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp)) }
                    item { SoftButton("Dividends received", Modifier.padding(horizontal = 20.dp).fillMaxWidth()) { app.open(Screen.Web("/app#/wealth/divreceived")) } }
                }
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }
}

@Composable
private fun MonthBars(months: List<Income.Month>, hide: Boolean) {
    val max = (months.maxOfOrNull { it.income } ?: 0.0).coerceAtLeast(1.0)
    var picked by remember { mutableStateOf(months.indexOfFirst { it.income > 0 }.coerceAtLeast(0)) }
    Row(Modifier.fillMaxWidth().height(120.dp), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.Bottom) {
        months.forEachIndexed { i, m ->
            Column(Modifier.weight(1f).fillMaxHeight().pressable(scaleTo = 0.95f, label = m.month) { picked = i }, verticalArrangement = Arrangement.Bottom, horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.fillMaxWidth().fillMaxHeight((m.income / max).toFloat().coerceIn(0.02f, 1f) * 0.82f).clip(RoundedCornerShape(6.dp))
                    .background(if (i == picked) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)))
                Text(m.month.take(1), style = MaterialTheme.typography.labelSmall, color = Pal.faint, maxLines = 1)
            }
        }
    }
    months.getOrNull(picked)?.let { m ->
        Text("${m.month}: ${if (hide) "••••" else Fmt.money(m.income)}" + if (m.from.isNotBlank()) " from ${m.from}" else "", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 8.dp))
    }
}
