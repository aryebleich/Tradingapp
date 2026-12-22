@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import org.json.JSONObject
import java.util.Locale

data class Band(val year: Int, val p10: Double, val p50: Double, val p90: Double)

object Sp500 {
    fun bands(o: JSONObject): List<Band> = o.optJSONArray("bands")?.objects()?.map {
        Band(it.optInt("year"), it.optDouble("p10"), it.optDouble("p50"), it.optDouble("p90"))
    }.orEmpty()

    fun pct(v: Double?) = if (v == null || v.isNaN()) "-" else String.format(Locale.US, "%+.1f%%", v)
    fun whole(v: Double) = "$" + String.format(Locale.US, "%,.0f", v)

    /** The day of the month a plan runs on: 1 to 28, so every month has it. */
    fun day(s: String): Int? = s.toIntOrNull()?.takeIf { it in 1..28 }
}

/** The S&P 500 plan: the index's history, a projection of a monthly plan, and an automatic investment. */
@Composable
fun Sp500Screen() {
    val app = LocalApp.current
    val d = rememberLoaded("sp500", app.version) { Api.obj("/sp500") }
    val x = d.data
    PullToRefreshBox(isRefreshing = d.busy && x != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
            BackHeader("S&P 500 plan") { app.back() }
            Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                when {
                    x == null && d.error == null -> SkeletonRows(6)
                    x == null -> Problem(d.error ?: "", d::refresh)
                    else -> {
                        History(x)
                        Projection(x)
                        AutoInvest(x, d::refresh)
                        Text(
                            "Past returns do not promise future returns. The index has fallen more than 50% before and took years to recover. Projections are simulations from history, not a forecast." +
                                (x.optString("source").takeIf { it.isNotBlank() }?.let { " Source: $it." } ?: ""),
                            style = MaterialTheme.typography.bodySmall, color = Pal.faint,
                        )
                        Spacer(Modifier.height(24.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun History(x: JSONObject) {
    Glass(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("S&P 500", style = MaterialTheme.typography.titleLarge)
                Text("Since ${x.optString("since").take(4)}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(Fmt.price(x.num("price")), style = MaterialTheme.typography.titleLarge.merge(Num))
                x.num("day")?.let { ChangePill(it) }
            }
        }
        val chart = x.optJSONArray("chart")?.let { a -> (0 until a.length()).map { a.optDouble(it) }.filter { !it.isNaN() } }.orEmpty()
        if (chart.size > 1) { Spacer(Modifier.height(10.dp)); TouchChart(chart, Modifier.fillMaxWidth(), height = 150.dp) }
        Spacer(Modifier.height(10.dp))
        Stats(listOf(
            "This year" to Sp500.pct(x.num("ytd")), "1 year" to Sp500.pct(x.num("y1")),
            "5 years, a year" to Sp500.pct(x.num("cagr5")), "10 years, a year" to Sp500.pct(x.num("cagr10")),
            "All years, a year" to Sp500.pct(x.num("cagrAll")), "Largest fall" to Sp500.pct(x.num("maxDrawdown")),
        ))
        val years = x.optJSONArray("years")?.objects().orEmpty().takeLast(12)
        if (years.isNotEmpty()) {
            Spacer(Modifier.height(12.dp))
            Text("Calendar years", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 6.dp)) {
                for (y in years) Tag("${y.optInt("year")} ${Sp500.pct(y.num("ret"))}", if (y.optDouble("ret") >= 0) Pal.up else Pal.down)
            }
        }
    }
}

@Composable
private fun Projection(x: JSONObject) {
    val funds = x.optJSONArray("funds")?.objects().orEmpty()
    var start by rememberSaveable { mutableStateOf("1000") }
    var month by rememberSaveable { mutableStateOf("300") }
    var years by rememberSaveable { mutableStateOf(20) }
    var goal by rememberSaveable { mutableStateOf("") }
    var fund by rememberSaveable { mutableStateOf(funds.firstOrNull()?.optString("symbol") ?: "VOO") }
    var res by remember { mutableStateOf<JSONObject?>(null) }
    var err by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(start, month, years, goal, fund) {
        delay(350)
        err = null
        res = try {
            Api.post("/sp500/projection", JSONObject().put("initial", Plan.n(start) ?: 0.0).put("perMonth", Plan.n(month) ?: 0.0)
                .put("years", years).put("fund", fund).apply { Plan.n(goal)?.let { put("goal", it) } })
        } catch (e: Exception) { err = e.message; null }
    }
    Section("What a monthly plan could grow to", "A range from thousands of paths drawn from the index's own history, after the fund's fee.") {
        if (funds.isNotEmpty()) Segmented(funds.map { it.optString("symbol") }, fund, { it }) { fund = it }
        funds.firstOrNull { it.optString("symbol") == fund }?.num("fee")?.let { Text("$fund costs $it% a year.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp)) }
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Input(start, { start = it }, "Start with $", Modifier.weight(1f), number = true)
            Input(month, { month = it }, "Each month $", Modifier.weight(1f), number = true)
        }
        Spacer(Modifier.height(10.dp))
        Segmented(listOf(5, 10, 20, 30), years, { "$it yrs" }) { years = it }
        Spacer(Modifier.height(10.dp))
        Input(goal, { goal = it }, "Goal (optional) $", number = true)
        Spacer(Modifier.height(12.dp))
        val r = res
        when {
            err != null -> Banner(err, Pal.down)
            r == null -> Skeleton(Modifier.fillMaxWidth().height(160.dp))
            else -> {
                BandChart(Sp500.bands(r))
                Spacer(Modifier.height(10.dp))
                Stats(listOf(
                    "You put in" to Sp500.whole(r.optDouble("contributed")), "Typical outcome" to Sp500.whole(r.optDouble("p50")),
                    "Bad case (1 in 10)" to Sp500.whole(r.optDouble("p10")), "Good case (1 in 10)" to Sp500.whole(r.optDouble("p90")),
                ))
                r.num("lossChance")?.let { Text("Chance of ending below what you put in: ${String.format(Locale.US, "%.0f", it)}%", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 8.dp)) }
                r.optJSONObject("goal")?.num("perMonthTypical")?.let { Text("To reach your goal in a typical path: about ${Sp500.whole(it)} a month.", style = MaterialTheme.typography.bodySmall, color = Pal.muted) }
            }
        }
    }
}

/** The 10th, 50th and 90th percentile paths. */
@Composable
private fun BandChart(b: List<Band>) {
    val hi = MaterialTheme.colorScheme.primary; val mid = Pal.up; val lo = Pal.warn
    Canvas(Modifier.fillMaxWidth().height(160.dp)) {
        if (b.size < 2) return@Canvas
        val top = b.maxOf { it.p90 }.takeIf { it > 0 } ?: 1.0
        fun X(i: Int) = i * size.width / (b.size - 1)
        fun Y(v: Double) = (size.height - v / top * size.height).toFloat()
        fun line(sel: (Band) -> Double, c: androidx.compose.ui.graphics.Color, w: Float) =
            drawPath(Path().apply { b.forEachIndexed { i, v -> if (i == 0) moveTo(X(i), Y(sel(v))) else lineTo(X(i), Y(sel(v))) } }, c, style = Stroke(w))
        val fill = Path().apply {
            b.forEachIndexed { i, v -> if (i == 0) moveTo(X(i), Y(v.p90)) else lineTo(X(i), Y(v.p90)) }
            for (i in b.indices.reversed()) lineTo(X(i), Y(b[i].p10))
            close()
        }
        drawPath(fill, hi.copy(alpha = 0.12f))
        line({ it.p90 }, hi, 3f); line({ it.p50 }, mid, 5f); line({ it.p10 }, lo, 3f)
    }
}

@Composable
private fun AutoInvest(x: JSONObject, reload: () -> Unit) {
    val app = LocalApp.current
    val funds = x.optJSONArray("funds")?.objects()?.map { it.optString("symbol") }.orEmpty().ifEmpty { listOf("VOO") }
    var fund by rememberSaveable { mutableStateOf(funds.first()) }
    var amount by rememberSaveable { mutableStateOf("100") }
    var day by rememberSaveable { mutableStateOf("1") }
    var weekly by rememberSaveable { mutableStateOf(false) }
    val act = rememberAction()
    Section("Invest automatically", "Buys a set dollar amount of the fund on a schedule, in the account you pick at the top of the app (${app.accountName}).") {
        Segmented(funds, fund, { it }) { fund = it }
        Spacer(Modifier.height(10.dp))
        Segmented(listOf(false, true), weekly, { if (it) "Weekly" else "Monthly" }) { weekly = it }
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Input(amount, { amount = it }, "Amount $", Modifier.weight(1f), number = true)
            if (!weekly) Input(day, { day = it.filter(Char::isDigit).take(2) }, "Day of month", Modifier.weight(1f), number = true)
        }
        if (app.live) Banner("This plan uses real money in ${app.accountName}.", Pal.live, Modifier.padding(top = 10.dp))
        Spacer(Modifier.height(10.dp))
        GradientButton(
            "Start plan", Modifier.fillMaxWidth(), busy = act.busy,
            enabled = (Plan.n(amount) ?: 0.0) >= 1 && (weekly || Sp500.day(day) != null),
        ) {
            act.run {
                val r = Api.post("/sp500/plan", JSONObject().put("fund", fund).put("amount", Plan.n(amount)).put("day", Sp500.day(day) ?: 1)
                    .put("account", app.account).put("repeat", if (weekly) "weekly" else "monthly"))
                reload(); "Plan started. First buy: ${r.optString("nextRun").take(10)}."
            }
        }
        ActionResult(act)
        val plans = x.optJSONArray("plans")?.objects().orEmpty()
        if (plans.isNotEmpty()) {
            Spacer(Modifier.height(12.dp))
            Text("Your plans", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
            for (p in plans) ListRow(
                "${Fmt.money(p.optDouble("notional"))} of ${p.optString("symbol")} ${p.optString("repeat").ifBlank { "monthly" }}",
                "${p.optString("account")} · next ${p.optString("next_run").take(10)}",
                symbol = p.optString("symbol"),
                trailing = { SoftButton("Stop", tint = Pal.down) { act.run { Api.call("DELETE", "/schedule/${p.optString("id")}"); reload(); "Plan stopped." } } },
            )
        }
    }
}
