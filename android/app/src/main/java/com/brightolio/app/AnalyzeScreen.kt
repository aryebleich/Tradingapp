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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.util.Locale

/**
 * The Stock & fund analyzer (MOBILE-37 part 3; the website's #/analyze overview, public/pages/invest.js): one page on a
 * stock or fund from GET /api/invest/analyze/:symbol: price, trend and volatility; fundamentals (for a fund its yearly
 * cost and what it tracks; for a company P/E, P/B, P/S, growth, margin, return on equity and size, each explained);
 * technical analysis with its notes; and earnings against expectations. Information, not a recommendation.
 * The labels and explanations are the website's.
 */
object Analyze {
    data class Line(val label: String, val value: String, val why: String = "")
    data class Quarter(val period: String, val estimate: Double?, val eps: Double?, val surprisePct: Double?) {
        val result: String? get() = if (eps == null || estimate == null) null else if (eps > estimate) "Beat" else if (eps < estimate) "Missed" else "In line"
    }
    data class Earnings(val available: Boolean, val note: String?, val next: String?, val summary: String?, val history: List<Quarter>)
    data class Report(val symbol: String, val name: String, val about: String, val head: List<Line>, val isFund: Boolean, val fundamentals: List<Line>,
                      val technical: List<Line>?, val notes: List<String>, val earnings: Earnings)

    val EXAMPLES = listOf("AAPL", "MSFT", "JPM", "VOO", "FXAIX", "SCHD")

    fun n(v: Double?, d: Int = 2): String = if (v == null || v.isNaN() || v.isInfinite()) "-" else {
        val s = String.format(Locale.US, "%,.${d}f", v); if (d > 0) s.trimEnd('0').trimEnd('.') else s
    }
    fun pc(v: Double?, d: Int = 1): String = if (v == null) "-" else (if (v > 0) "+" else "") + String.format(Locale.US, "%.${d}f", v) + "%"
    private fun s(o: JSONObject?, k: String) = o?.optString(k)?.takeIf { it.isNotBlank() && it != "null" }

    fun parse(sym: String, d: JSONObject): Report {
        val p = d.optJSONObject("profile") ?: JSONObject()
        val rt = p.optJSONObject("ratios") ?: JSONObject(); val fd = p.optJSONObject("fundamentals") ?: JSONObject()
        val etf = p.optJSONObject("etf"); val fund = d.optJSONObject("fund"); val t = d.optJSONObject("technical")
        val cap = rt.optJSONObject("capClass")
        val about = listOfNotNull(s(p.optJSONObject("company"), "industry") ?: s(etf, "about") ?: s(fund, "holds"), s(cap, "name")).joinToString(" · ")
        val head = listOf(
            Line("Price", if (t != null) Fmt.money(t.num("price")) else "-"), Line("1 year", pc(t?.num("change1y"))),
            Line("Trend", s(t, "trend") ?: "-"), Line("Volatility", t?.num("volatility")?.let { "${n(it)}%" } ?: "-", "a year"),
        )
        val isFund = fund != null || etf != null
        val fundamentals = if (isFund) {
            val cost = fund?.num("cost") ?: etf?.num("expenseRatio")
            buildList {
                add(Line("Yearly cost", "${cost?.let { n(it) } ?: "-"}%", "\$${n(cost?.times(100))} a year per \$10,000"))
                add(Line("Tracks", s(fund, "holds") ?: s(etf, "index") ?: "-"))
                if (fund != null) { add(Line("Minimum", fund.num("min")?.takeIf { it > 0 }?.let { Fmt.money(it) } ?: "None")); add(Line("Management", s(fund, "managed") ?: "-")) }
            }
        } else {
            val ni = fd.num("netIncome"); val eq = fd.num("equity")
            listOf(
                Line("P/E (price / earnings)", n(rt.num("pe"), 1), "How many years of today's profit the price pays for. The S&P 500 has averaged roughly 15-25."),
                Line("P/B (price / book)", n(rt.num("pb"), 1), "Price against what the company owns minus what it owes."),
                Line("P/S (price / sales)", n(rt.num("ps"), 1), "Price against a year of revenue."),
                Line("Earnings per share", fd.num("eps")?.let { Fmt.money(it) } ?: "-", "The last full year."),
                Line("Revenue growth", pc(fd.num("revenueGrowth")), "Last year against the year before."),
                Line("Earnings growth", pc(fd.num("epsGrowth")), "Earnings per share against the year before."),
                Line("Profit margin", rt.num("netMargin")?.let { n(it, 1) + "%" } ?: "-", "Profit kept from each dollar of sales."),
                Line("Return on equity", if (ni != null && eq != null && eq > 0) n(ni / eq * 100, 1) + "%" else "-", "Profit against shareholders' money."),
                Line("Market value", rt.num("marketCap")?.takeIf { it > 0 }?.let { "\$" + n(it / 1e9, 1) + "B" } ?: "-", s(cap, "about") ?: ""),
            )
        }
        val technical = t?.let {
            listOf(
                Line("50-day avg", Fmt.money(it.num("sma50"))), Line("200-day avg", Fmt.money(it.num("sma200"))), Line("RSI (14)", n(it.num("rsi14"), 0)),
                Line("52-week range", "${it.num("rangePos")?.let { r -> n(r, 0) } ?: "-"}%", "${Fmt.money(it.num("low52"))} – ${Fmt.money(it.num("high52"))}"),
                Line("1 month", pc(it.num("change1m"))), Line("3 months", pc(it.num("change3m"))), Line("6 months", pc(it.num("change6m"))),
                Line("MACD", "${n(it.num("macd"), 2)} / ${n(it.num("macdSignal"), 2)}", "line / signal"),
            )
        }
        val notes = t?.optJSONArray("notes")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
        return Report(sym, s(p, "name") ?: s(p.optJSONObject("company"), "name") ?: sym, about, head, isFund, fundamentals, technical, notes, earnings(d.optJSONObject("earnings")))
    }

    fun earnings(e: JSONObject?): Earnings {
        if (e == null || !e.optBoolean("available")) return Earnings(false, s(e, "note") ?: "Not available.", null, null, emptyList())
        val nx = e.optJSONObject("next")
        val next = nx?.let {
            buildString {
                append("Next report: ${it.optString("date")}"); s(it, "when")?.let { w -> append(" $w") }
                it.num("epsEstimate")?.let { v -> append(" · analysts expect EPS ${Fmt.money(v)}") }
                it.num("revenueEstimate")?.takeIf { v -> v > 0 }?.let { v -> append(" and revenue \$${n(v / 1e9, 2)}B") }
            }
        }
        val hist = e.optJSONArray("history")?.objects().orEmpty().map { h -> Quarter(s(h, "period") ?: "Q${h.optInt("quarter")} ${h.optInt("year")}", h.num("estimate"), h.num("eps"), h.num("surprisePct")) }
        return Earnings(true, null, next, s(e.optJSONObject("score"), "summary"), hist)
    }
}

@Composable
fun AnalyzeScreen(start: String? = null) {
    val app = LocalApp.current
    val open = web()
    var input by rememberSaveable { mutableStateOf(start.orEmpty()) }
    var sym by rememberSaveable { mutableStateOf(start?.uppercase()) }
    val data = rememberLoaded(sym) { sym?.let { Analyze.parse(it, Api.obj("/invest/analyze/" + java.net.URLEncoder.encode(it, "UTF-8"))) } }
    fun go(s: String) { val v = s.trim().uppercase(); if (v.isNotEmpty()) { input = v; sym = v } }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Stock & fund analyzer") { app.back() }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
            Text("Fundamentals, technical analysis and earnings against expectations for any stock or fund, in one place.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp))
            Row(Modifier.padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Input(input, { input = it.uppercase().take(12) }, "Symbol", Modifier.weight(1f), hint = "AAPL or VOO")
                Spacer(Modifier.width(8.dp))
                SoftButton("Analyze") { go(input) }
            }
            Row(Modifier.padding(horizontal = 20.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for (e in Analyze.EXAMPLES) Pill(e, e == sym) { go(e) }
            }
            val r = data.data
            when {
                sym == null -> {}
                r == null && data.error == null -> Box(Modifier.padding(20.dp)) { SkeletonRows(5) }
                r == null -> Box(Modifier.padding(20.dp)) { Problem(data.error ?: "", data::refresh) }
                else -> {
                    Glass(Modifier.padding(horizontal = 20.dp, vertical = 12.dp).fillMaxWidth()) {
                        Text(r.name, style = MaterialTheme.typography.headlineSmall)
                        Text(listOf(r.symbol, r.about).filter { it.isNotBlank() }.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                        SymSteps("analyze", r.symbol)
                        Spacer(Modifier.height(10.dp))
                        Stats(r.head.map { it.label to it.value })
                        Spacer(Modifier.height(12.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            GradientButton("Trade ${r.symbol}", Modifier.weight(1f)) { app.trade(r.symbol) }
                            SoftButton("Chart", Modifier.weight(1f)) { app.asset(r.symbol) }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                            SoftButton("Research", Modifier.weight(1f), tint = Pal.muted) { app.open(Screen.Research(r.symbol)) }
                            SoftButton("Compare", Modifier.weight(1f), tint = Pal.muted) { open("/app#/analyze/compare?symbols=${r.symbol},SPY") }
                        }
                    }
                    Section("Fundamentals", modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                        for (l in r.fundamentals) LineRow(l)
                        Text(if (r.isFund) "Funds have no P/E of their own; what matters most over decades is the yearly cost and what the fund holds." else "From the company's filings with the SEC (the last complete year).",
                            style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 6.dp))
                    }
                    Section("Technical analysis", modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                        if (r.technical == null) Text("Not enough price history.", color = Pal.muted)
                        else {
                            for (l in r.technical) LineRow(l)
                            for (x in r.notes) Text("•  $x", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 2.dp))
                        }
                    }
                    Section("Earnings vs expectations", modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                        val e = r.earnings
                        if (!e.available) Text(e.note ?: "Not available.", color = Pal.muted)
                        else {
                            e.next?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
                            e.summary?.let { Text(it, style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(vertical = 6.dp)) }
                            if (e.history.isEmpty()) Text("No reported quarters", color = Pal.muted)
                            for (q in e.history) Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(q.period, style = MaterialTheme.typography.titleSmall)
                                    Text("Expected ${q.estimate?.let { Fmt.money(it) } ?: "-"} · reported ${q.eps?.let { Fmt.money(it) } ?: "-"} · ${Analyze.pc(q.surprisePct)}", style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted)
                                }
                                q.result?.let { Tag(it, when (it) { "Beat" -> Pal.up; "Missed" -> Pal.down; else -> Pal.muted }) }
                            }
                        }
                    }
                    Text("Information for your own research, not a recommendation to buy or sell.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp))
                    Spacer(Modifier.height(24.dp))
                }
            }
        }
    }
}

@Composable
private fun LineRow(l: Analyze.Line) {
    Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(l.label, style = MaterialTheme.typography.bodyMedium)
            if (l.why.isNotBlank()) Text(l.why, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        }
        Spacer(Modifier.width(10.dp))
        Text(l.value, style = MaterialTheme.typography.titleSmall.merge(Num))
    }
}
