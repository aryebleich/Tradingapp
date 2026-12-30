@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Insights
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.net.URLEncoder
import java.util.Locale

/** One contract of the chain (GET /api/optdesk/chain/:u, src/trading/optionsdesk.js enrich). */
data class OptContract(
    val symbol: String, val call: Boolean, val strike: Double, val bid: Double?, val ask: Double?, val mid: Double?,
    val iv: Double?, val delta: Double?, val moneyness: String, val oi: Double?, val probItm: Double?,
)

data class OptChain(
    val underlying: String, val spot: Double?, val expiration: String, val dte: Double?, val expirations: List<Pair<String, Int>>,
    val movePct: Double?, val oneSd: Double?, val contracts: List<OptContract>,
)

/** A row of "Return if the price moves": the move, the price, and P/L today, halfway and at expiry. */
data class Scenario(val move: Double, val price: Double, val pnl: List<Double>)

object Options {
    fun contract(o: JSONObject) = OptContract(
        o.optString("symbol"), o.optString("type") == "call", o.optDouble("strike"), o.num("bid"), o.num("ask"), o.num("mid"),
        o.num("iv"), o.num("delta"), o.optString("moneyness"), o.num("openInterest"), o.num("probItm"),
    )

    fun chain(o: JSONObject) = OptChain(
        o.optString("underlying"), o.num("spot"), o.optString("expiration"), o.num("dte"),
        o.optJSONArray("expirations")?.objects()?.map { it.optString("date") to it.optInt("dte") }.orEmpty(),
        o.optJSONObject("expectedMove")?.num("pct"), o.optJSONObject("expectedMove")?.num("oneSd"),
        o.optJSONArray("contracts")?.objects()?.map(::contract).orEmpty(),
    )

    /** Strikes around the price: [count] on each side of the one closest to [spot], each with its call and put. */
    fun rows(c: OptChain, count: Int = 10): List<Triple<Double, OptContract?, OptContract?>> {
        val strikes = c.contracts.map { it.strike }.distinct().sorted()
        if (strikes.isEmpty()) return emptyList()
        val s = c.spot ?: strikes[strikes.size / 2]
        val at = strikes.indices.minBy { kotlin.math.abs(strikes[it] - s) }
        return strikes.subList((at - count).coerceAtLeast(0), (at + count + 1).coerceAtMost(strikes.size)).map { k ->
            Triple(k, c.contracts.firstOrNull { it.strike == k && it.call }, c.contracts.firstOrNull { it.strike == k && !it.call })
        }
    }

    fun scenarios(a: JSONObject): List<Scenario> = a.optJSONArray("scenarios")?.objects()?.map { s ->
        Scenario(s.optDouble("move"), s.optDouble("price"), s.optJSONArray("cells")?.objects()?.map { it.optDouble("pnl") }.orEmpty())
    }.orEmpty()

    /** The order the website sends (POST /api/alpaca/orders): a day limit order to open. */
    fun order(symbol: String, buy: Boolean, qty: Int, limit: Double): JSONObject = JSONObject()
        .put("symbol", symbol).put("side", if (buy) "buy" else "sell").put("qty", qty).put("type", "limit")
        .put("limit_price", limit).put("time_in_force", "day").put("position_intent", if (buy) "buy_to_open" else "sell_to_open")

    fun money(v: Any?): String = when (v) {
        "unlimited" -> "Unlimited"
        is Number -> (if (v.toDouble() < 0) "-$" else "$") + String.format(Locale.US, "%,.2f", kotlin.math.abs(v.toDouble()))
        else -> "-"
    }

    fun moneyness(m: String) = when (m) { "ITM" -> "In the money"; "ATM" -> "At the money"; else -> "Out of the money" }
    fun strike(k: Double) = if (k % 1.0 == 0.0) k.toLong().toString() else String.format(Locale.US, "%.2f", k).trimEnd('0')
    fun p(v: Double?) = if (v == null) "-" else String.format(Locale.US, "%.2f", v)
}

/** The options chain for one underlying and expiration: calls and puts by strike around the price. */
@Composable
fun OptionsScreen(start: String? = null) {
    val app = LocalApp.current
    var und by rememberSaveable { mutableStateOf(SymLinks.clean(start).ifEmpty { "SPY" }) }
    var typed by rememberSaveable { mutableStateOf(und) }
    var exp by rememberSaveable { mutableStateOf("") }
    val d = rememberLoaded("chain", und, exp, everyMs = 20_000) {
        Options.chain(Api.obj("/optdesk/chain/" + URLEncoder.encode(und, "UTF-8") + (if (exp.isNotBlank()) "?expiration=$exp" else "")))
    }
    val c = d.data
    PullToRefreshBox(isRefreshing = d.busy && c != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding()) {
            item { BackHeader("Options") { app.back() } }
            item {
                Row(Modifier.padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Input(typed, { typed = it.uppercase().filter { ch -> ch.isLetterOrDigit() }.take(6) }, "Underlying", Modifier.weight(1f))
                    SoftButton("Load") { if (typed.isNotBlank()) { und = typed; exp = "" } }
                }
            }
            item { SymSteps("options", und, Modifier.padding(horizontal = 20.dp)) }
            when {
                c == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(6) } }
                c == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                else -> {
                    item {
                        LazyRow(contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(c.expirations.take(24)) { (date, dte) -> Pill("${date.substring(5)} · ${dte}d", date == c.expiration) { exp = date } }
                        }
                    }
                    item {
                        Glass(Modifier.padding(horizontal = 20.dp).fillMaxWidth()) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(c.underlying, style = MaterialTheme.typography.titleLarge)
                                    Text("Expires ${c.expiration} · ${c.dte?.toInt() ?: "-"} days", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                }
                                Text(Fmt.price(c.spot), style = numStyle(androidx.compose.ui.unit.TextUnit(22f, androidx.compose.ui.unit.TextUnitType.Sp)))
                            }
                            if (c.movePct != null) Text(
                                "Expected move by expiry: about ±${String.format(Locale.US, "%.1f", c.movePct)}%" + (c.oneSd?.let { " (±${Fmt.price(it)})" } ?: "") + ", from the at-the-money straddle.",
                                style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 8.dp),
                            )
                        }
                    }
                    item {
                        Row(Modifier.padding(horizontal = 20.dp).padding(top = 14.dp, bottom = 4.dp)) {
                            Text("Calls · bid / ask · Δ", style = MaterialTheme.typography.labelMedium, color = Pal.up, modifier = Modifier.weight(1f))
                            Text("Strike", style = MaterialTheme.typography.labelMedium, color = Pal.muted, modifier = Modifier.width(70.dp), textAlign = TextAlign.Center)
                            Text("Puts · bid / ask · Δ", style = MaterialTheme.typography.labelMedium, color = Pal.down, modifier = Modifier.weight(1f), textAlign = TextAlign.End)
                        }
                    }
                    val rows = Options.rows(c)
                    if (rows.isEmpty()) item { Empty(Icons.Outlined.Insights, "No contracts", "This expiration has no contracts trading now.") }
                    items(rows.size) { i ->
                        val (k, call, put) = rows[i]
                        val atm = c.spot != null && rows.minBy { kotlin.math.abs(it.first - c.spot) }.first == k
                        Row(
                            Modifier.padding(horizontal = 20.dp, vertical = 3.dp).fillMaxWidth().clip(RoundedCornerShape(14.dp))
                                .background(if (atm) MaterialTheme.colorScheme.primary.copy(alpha = 0.12f) else Pal.card),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            ChainCell(call, Modifier.weight(1f), Alignment.Start) { call?.let { app.open(Screen.OptionContract(it.symbol)) } }
                            Text(Options.strike(k), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, modifier = Modifier.width(70.dp), textAlign = TextAlign.Center)
                            ChainCell(put, Modifier.weight(1f), Alignment.End) { put?.let { app.open(Screen.OptionContract(it.symbol)) } }
                        }
                    }
                    item {
                        Text(
                            "Shaded cells are in the money. Tap a call or a put to see its cost, break-even, chance of profit and payoff. Options can lose their whole value; read the Options Disclosure Document before trading.",
                            style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(20.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ChainCell(c: OptContract?, modifier: Modifier, align: Alignment.Horizontal, onClick: () -> Unit) {
    val itm = c?.moneyness == "ITM"
    Column(
        modifier.clip(RoundedCornerShape(12.dp)).background(if (itm) (if (c!!.call) Pal.up else Pal.down).copy(alpha = 0.10f) else androidx.compose.ui.graphics.Color.Transparent)
            .pressable(enabled = c != null, scaleTo = 0.97f, onClick = onClick).padding(horizontal = 10.dp, vertical = 8.dp),
        horizontalAlignment = align,
    ) {
        if (c == null) { Text("-", color = Pal.faint); return@Column }
        Text("${Options.p(c.bid)} / ${Options.p(c.ask)}", style = MaterialTheme.typography.bodyMedium.merge(Num))
        Text("Δ ${Options.p(c.delta)} · IV ${c.iv?.let { String.format(Locale.US, "%.0f%%", it) } ?: "-"}", style = MaterialTheme.typography.labelSmall, color = Pal.muted)
    }
}

/** One contract in depth: what it costs, the most it can lose or make, break-even, payoff over time, and the order. */
@Composable
fun OptionContractScreen(symbol: String) {
    val app = LocalApp.current
    var buy by rememberSaveable { mutableStateOf(true) }
    var qty by rememberSaveable { mutableStateOf(1) }
    var limit by rememberSaveable { mutableStateOf("") }
    var whenIdx by rememberSaveable { mutableStateOf(2) }
    var ack by remember { mutableStateOf(false) }
    var review by remember { mutableStateOf(false) }
    val d = rememberLoaded("ct", symbol, buy, qty) { Api.obj("/optdesk/contract/" + URLEncoder.encode(symbol, "UTF-8") + "?side=${if (buy) "buy" else "sell"}&qty=$qty") }
    val act = rememberAction()
    val alpaca = app.account.startsWith("alpaca")
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
        BackHeader(symbol) { app.back() }
        val x = d.data
        val c = x?.optJSONObject("contract"); val a = x?.optJSONObject("analysis")
        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            when {
                x == null && d.error == null -> SkeletonRows(5)
                x == null || c == null || a == null -> Problem(d.error ?: "That contract is not trading now.", d::refresh)
                else -> {
                    if (limit.isBlank()) c.num("mid")?.let { limit = String.format(Locale.US, "%.2f", it) }
                    Glass(Modifier.fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("${if (c.optString("type") == "call") "Call" else "Put"} ${Options.strike(c.optDouble("strike"))}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                            Tag(Options.moneyness(c.optString("moneyness")), if (c.optString("moneyness") == "ITM") Pal.up else Pal.muted)
                        }
                        Text("Expires ${c.optString("expiration")} (${c.optDouble("dte").toInt()} days) · underlying ${Fmt.price(x.num("spot"))}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                        Spacer(Modifier.height(10.dp))
                        Stats(listOf(
                            "Premium (mid)" to Options.p(c.num("mid")), "Bid / ask" to "${Options.p(c.num("bid"))} / ${Options.p(c.num("ask"))}",
                            "Implied volatility" to (c.num("iv")?.let { "$it%" } ?: "-"), "Delta" to Options.p(c.num("delta")),
                            "Theta (a share a day)" to Options.p(c.num("theta")), "Chance in the money" to (c.num("probItm")?.let { "${it.toInt()}%" } ?: "-"),
                        ))
                    }
                    Segmented(listOf(true, false), buy, { if (it) "Buy to open" else "Sell to open" }) { buy = it; ack = false }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        SoftButton("−") { if (qty > 1) qty-- }
                        Text("$qty contract${if (qty > 1) "s" else ""}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f), textAlign = TextAlign.Center)
                        SoftButton("+") { if (qty < 100) qty++ }
                    }
                    Input(limit, { limit = it }, "Limit price (a share)", number = true)
                    Glass(Modifier.fillMaxWidth()) {
                        Stats(listOf(
                            (if (buy) "Cost" else "Credit received") to Options.money(kotlin.math.abs(a.optDouble("cost"))),
                            "Most you can lose" to Options.money(a.opt("maxLoss")), "Most you can gain" to Options.money(a.opt("maxGain")),
                            "Break-even at expiry" to Options.p(a.num("breakeven")), "Chance of profit" to "${a.optDouble("probProfit")}%",
                            "Time decay" to Options.money(a.num("thetaPerDay")) + " / day",
                        ))
                        a.optString("assignment").takeIf { it.isNotBlank() && it != "null" }?.let { Banner(it, Pal.warn, Modifier.padding(top = 8.dp)) }
                    }
                    val sc = Options.scenarios(a)
                    if (sc.isNotEmpty()) Section("Payoff", "Profit or loss as the price moves. Slide through time: decay and volatility change the value before expiry.") {
                        Segmented(listOf(0, 1, 2), whenIdx, { listOf("Today", "Halfway", "At expiry")[it] }) { whenIdx = it }
                        Spacer(Modifier.height(10.dp))
                        Payoff(sc, whenIdx, x.num("spot"))
                        Spacer(Modifier.height(8.dp))
                        for (s in sc.filter { it.move in listOf(-10.0, -5.0, 0.0, 5.0, 10.0) }) Row(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
                            Text("${if (s.move > 0) "+" else ""}${s.move.toInt()}% · ${Fmt.price(s.price)}", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.weight(1f))
                            val v = s.pnl.getOrNull(whenIdx) ?: 0.0
                            Text(Options.money(v), style = MaterialTheme.typography.bodySmall, color = if (v >= 0) Pal.up else Pal.down)
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(ack, { ack = it })
                        Text(
                            "I understand that " + if (buy) "I can lose the whole premium." else if (c.optString("type") == "call") "a call sold without the shares has unlimited risk." else "I may have to buy 100 shares a contract at the strike.",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                    if (!alpaca) Banner("Options trade on an Alpaca account. Pick one in Account → Brokerages & accounts.", Pal.muted)
                    GradientButton("Review ${if (buy) "buy" else "sell"} of $qty", Modifier.fillMaxWidth(), enabled = alpaca && ack && (Plan.n(limit) ?: 0.0) > 0, busy = act.busy) { review = true }
                    ActionResult(act)
                    Text("Options are not suitable for every investor. Time decay and changes in volatility move the price even when the stock does not. Short options can be assigned at any time.",
                        style = MaterialTheme.typography.bodySmall, color = Pal.faint)
                    Spacer(Modifier.height(24.dp))
                }
            }
        }
    }
    if (review) {
        val lim = Plan.n(limit) ?: 0.0
        AlertDialog(
            onDismissRequest = { review = false },
            title = { Text("${if (buy) "Buy" else "Sell"} $qty $symbol to open?") },
            text = {
                Column {
                    Text("Limit ${Options.p(lim)} a share · day order · about ${Options.money(lim * 100 * qty)} in total.", style = MaterialTheme.typography.bodyMedium)
                    Text("Account: ${app.accountName}" + if (app.live) " (real money)" else "", color = if (app.live) Pal.live else Pal.muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 6.dp))
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    review = false
                    act.run { val r = Api.post("/alpaca/orders?acct=" + URLEncoder.encode(app.account, "UTF-8"), Options.order(symbol, buy, qty, lim)); app.version++; "Order ${r.optString("status").ifBlank { "sent" }}." }
                }) { Text("Send order", color = if (app.live) Pal.live else MaterialTheme.colorScheme.primary) }
            },
            dismissButton = { TextButton(onClick = { review = false }) { Text("Cancel") } },
        )
    }
}

@Composable
fun Stats(items: List<Pair<String, String>>) {
    androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), maxItemsInEachRow = 2) {
        for ((k, v) in items) Column(Modifier.weight(1f)) {
            Text(k, style = MaterialTheme.typography.labelMedium, color = Pal.muted)
            Text(v, style = MaterialTheme.typography.titleMedium.merge(Num))
        }
    }
}

/** The payoff line across the price moves, with zero and today's price marked. */
@Composable
private fun Payoff(sc: List<Scenario>, idx: Int, spot: Double?) {
    val up = Pal.up; val down = Pal.down; val grid = Pal.stroke; val mark = Pal.muted
    Box(Modifier.fillMaxWidth().height(170.dp)) {
        Canvas(Modifier.fillMaxSize()) {
            val pts = sc.map { it.price to (it.pnl.getOrNull(idx) ?: 0.0) }
            if (pts.size < 2) return@Canvas
            val x0 = pts.first().first; val x1 = pts.last().first
            val lo = minOf(pts.minOf { it.second }, 0.0); val hi = maxOf(pts.maxOf { it.second }, 0.0)
            val span = (hi - lo).takeIf { it > 0 } ?: 1.0
            fun X(v: Double) = ((v - x0) / (x1 - x0) * size.width).toFloat()
            fun Y(v: Double) = (size.height - (v - lo) / span * size.height).toFloat()
            drawLine(grid, Offset(0f, Y(0.0)), Offset(size.width, Y(0.0)), 2f)
            spot?.let { drawLine(mark, Offset(X(it), 0f), Offset(X(it), size.height), 2f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 8f))) }
            val path = Path().apply { pts.forEachIndexed { i, (p, v) -> if (i == 0) moveTo(X(p), Y(v)) else lineTo(X(p), Y(v)) } }
            drawPath(path, if (pts.last().second >= pts.first().second) up else down, style = Stroke(5f))
            for ((p, v) in pts) drawCircle(if (v >= 0) up else down, 6f, Offset(X(p), Y(v)))
        }
    }
}
