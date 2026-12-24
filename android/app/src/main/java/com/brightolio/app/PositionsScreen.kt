@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import java.util.Locale
import kotlin.math.abs

/**
 * Positions (MOBILE-29), the first tab of Activity: every holding of the chosen account with live prices,
 * the account's totals and how it is split, sorting and filters, and a detail panel per holding with Buy
 * more, Sell and Close. Close sells a share of the position (25, 50, 75 or 100%) at the market price through
 * POST /api/orders, the same route as every order: a real-money account keeps its warning and its
 * security check, and nothing is sent until the swipe.
 */
object Holdings {
    data class Row(val symbol: String, val qty: Double, val avg: Double?, val price: Double?, val value: Double, val pnl: Double?, val pnlPct: Double?, val day: Double?, val weight: Double) {
        val short: Boolean get() = qty < 0
        val cost: Double? get() = avg?.let { it * abs(qty) }
        /** The price move, in percent, that would bring the position back to what it cost. */
        val breakEven: Double? get() = if (avg == null || price == null || price == 0.0) null else (avg - price) / price * 100
    }
    data class Totals(val value: Double, val day: Double?, val pnl: Double, val cost: Double, val cash: Double?, val equity: Double?) {
        val pnlPct: Double? get() = if (cost > 0) pnl / cost * 100 else null
    }

    enum class Sort(val label: String) { Value("Value"), Today("Today"), Gain("Gain $"), GainPct("Gain %"), Name("A–Z") }
    enum class Filter(val label: String) { All("All"), Winners("Winners"), Losers("Losers") }

    /** The positions with the live price when there is one: value and gain follow it. */
    fun rows(list: List<Position>, live: Map<String, Tick> = emptyMap()): List<Row> {
        val base = list.filter { (it.qty ?: 0.0) != 0.0 }.map { p ->
            val q = p.qty ?: 0.0
            val px = live[p.symbol]?.price ?: p.price
            val value = if (px != null) px * q else p.value ?: 0.0
            val pnl = if (px != null && p.avg != null) (px - p.avg) * q else p.pnl
            val cost = p.avg?.let { it * abs(q) }
            Row(p.symbol, q, p.avg, px, value, pnl, if (pnl != null && cost != null && cost > 0) pnl / cost * 100 else null, p.dayPl, 0.0)
        }
        val gross = base.sumOf { abs(it.value) }.takeIf { it > 0 } ?: 1.0
        return base.map { it.copy(weight = abs(it.value) / gross * 100) }
    }

    fun totals(rows: List<Row>, cash: Double?, equity: Double?) = Totals(
        rows.sumOf { it.value }, rows.mapNotNull { it.day }.takeIf { it.isNotEmpty() }?.sum(), rows.sumOf { it.pnl ?: 0.0 }, rows.sumOf { it.cost ?: 0.0 }, cash, equity,
    )

    fun arrange(rows: List<Row>, sort: Sort, filter: Filter): List<Row> {
        val f = when (filter) { Filter.All -> rows; Filter.Winners -> rows.filter { (it.pnl ?: 0.0) > 0 }; Filter.Losers -> rows.filter { (it.pnl ?: 0.0) < 0 } }
        return when (sort) {
            Sort.Value -> f.sortedByDescending { abs(it.value) }
            Sort.Today -> f.sortedByDescending { it.day ?: Double.NEGATIVE_INFINITY }
            Sort.Gain -> f.sortedByDescending { it.pnl ?: Double.NEGATIVE_INFINITY }
            Sort.GainPct -> f.sortedByDescending { it.pnlPct ?: Double.NEGATIVE_INFINITY }
            Sort.Name -> f.sortedBy { it.symbol }
        }
    }

    /** The shares a close of [pct] percent sells (all of them at 100%); fractions kept to 6 places. */
    fun closeQty(qty: Double, pct: Int): Double {
        val q = abs(qty)
        if (pct >= 100) return q
        return Math.floor(q * pct / 100.0 * 1e6) / 1e6
    }

    /** The order that closes part or all of a position: sell a long, buy back a short, at the market price. */
    fun closeOrder(account: String, r: Row, pct: Int) =
        OrderForm.body(account, r.symbol, if (r.short) "buy" else "sell", "market", false, closeQty(r.qty, pct), null, null, null, false, false, null, null)

    fun pct(v: Double?, signed: Boolean = true) = if (v == null || v.isNaN()) "" else String.format(Locale.US, if (signed) "%+.2f%%" else "%.1f%%", v)

    /** Colours for the split bar: the largest holdings, then "Other". */
    val COLORS = listOf(Color(0xFF60A5FA), Color(0xFF34D399), Color(0xFFA78BFA), Color(0xFFF59E0B), Color(0xFFF472B6), Color(0xFF22D3EE))
}

@Stable
class PositionsState {
    var sort by mutableStateOf(Holdings.Sort.Value)
    var filter by mutableStateOf(Holdings.Filter.All)
    var open by mutableStateOf<String?>(null)
    var closing by mutableStateOf<Holdings.Row?>(null)
}

@Composable
fun rememberPositionsState() = remember { PositionsState() }

/** The Positions tab's rows inside Activity's list. */
fun LazyListScope.positionsItems(app: AppState, acct: Loaded<Account>, live: Map<String, Tick>, st: PositionsState) {
    val a = acct.data
    when {
        a == null && acct.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(5) } }
        a == null -> item { Box(Modifier.padding(20.dp)) { Problem(acct.error ?: "", acct::refresh) } }
        a.positions.isEmpty() -> item {
            Empty(Icons.Outlined.AccountBalanceWallet, "No positions yet", "What ${app.accountName} holds shows up here, with live prices.", "Place an order") { app.trade(null) }
        }
        else -> {
            val rows = Holdings.rows(a.positions, live)
            val t = Holdings.totals(rows, a.cash, a.equity)
            item { TotalsCard(t, rows, app.hide, live.isNotEmpty()) }
            item {
                Column(Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text("Sort", style = MaterialTheme.typography.labelLarge, color = Pal.muted)
                        for (s in Holdings.Sort.entries) Pill(s.label, st.sort == s) { st.sort = s }
                    }
                    Spacer(Modifier.height(8.dp))
                    Segmented(Holdings.Filter.entries, st.filter, { it.label }) { st.filter = it }
                }
            }
            val shown = Holdings.arrange(rows, st.sort, st.filter)
            if (shown.isEmpty()) item { Text("No ${st.filter.label.lowercase()} right now.", style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.padding(20.dp)) }
            items(shown, key = { "p" + it.symbol }) { r ->
                HoldingCard(r, app.hide, st.open == r.symbol, onToggle = { st.open = if (st.open == r.symbol) null else r.symbol },
                    onBuy = { app.trade(r.symbol, "buy") }, onSell = { app.trade(r.symbol, "sell") }, onChart = { app.asset(r.symbol) }, onClose = { st.closing = r })
            }
            item { Spacer(Modifier.height(8.dp)) }
        }
    }
}

@Composable
private fun TotalsCard(t: Holdings.Totals, rows: List<Holdings.Row>, hide: Boolean, live: Boolean) {
    fun m(v: Double?) = if (hide) "••••" else Fmt.money(v)
    val up = Pal.up; val down = Pal.down
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Holdings", style = MaterialTheme.typography.labelLarge, color = Pal.muted, modifier = Modifier.weight(1f))
            if (live) { LiveDot(); Spacer(Modifier.width(6.dp)); Text("Live", style = MaterialTheme.typography.labelMedium, color = Pal.muted) }
        }
        Text(m(t.value), style = MaterialTheme.typography.displaySmall.merge(Num))
        if (!hide) Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            t.day?.let { Text("${Fmt.signed(it)} today", style = MaterialTheme.typography.bodyMedium.merge(Num), color = if (it >= 0) up else down) }
            Text("${Fmt.signed(t.pnl)} ${Holdings.pct(t.pnlPct)} total", style = MaterialTheme.typography.bodyMedium.merge(Num), color = if (t.pnl >= 0) up else down)
        }
        Spacer(Modifier.height(12.dp))
        SplitBar(rows)
        Spacer(Modifier.height(10.dp))
        Row {
            Stat("Cash", m(t.cash), Modifier.weight(1f))
            Stat("Positions", rows.size.toString(), Modifier.weight(1f))
            Stat("Cost", m(t.cost), Modifier.weight(1f))
        }
    }
}

@Composable
private fun Stat(k: String, v: String, modifier: Modifier) {
    Column(modifier) {
        Text(k, style = MaterialTheme.typography.labelMedium, color = Pal.faint)
        Text(v, style = MaterialTheme.typography.titleSmall.merge(Num))
    }
}

/** How the account is split: the five largest holdings and the rest, as one bar with a legend. */
@Composable
private fun SplitBar(rows: List<Holdings.Row>) {
    val top = rows.sortedByDescending { it.weight }
    val parts = top.take(5).map { it.symbol to it.weight } + (top.drop(5).sumOf { it.weight }.takeIf { it > 0.05 }?.let { listOf("Other" to it) } ?: emptyList())
    Row(Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(5.dp))) {
        parts.forEachIndexed { i, (_, w) -> Box(Modifier.weight(w.toFloat().coerceAtLeast(0.5f)).fillMaxHeight().background(Holdings.COLORS[i % Holdings.COLORS.size])) }
    }
    FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        parts.forEachIndexed { i, (s, w) ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(8.dp).clip(CircleShape).background(Holdings.COLORS[i % Holdings.COLORS.size])); Spacer(Modifier.width(5.dp))
                Text("$s ${Holdings.pct(w, false)}", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
            }
        }
    }
}

@Composable
private fun HoldingCard(r: Holdings.Row, hide: Boolean, open: Boolean, onToggle: () -> Unit, onBuy: () -> Unit, onSell: () -> Unit, onChart: () -> Unit, onClose: () -> Unit) {
    val tone = if ((r.pnl ?: 0.0) >= 0) Pal.up else Pal.down
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 5.dp).fillMaxWidth().animateContentSize(), padding = 14.dp) {
        Row(Modifier.fillMaxWidth().pressable(scaleTo = 0.99f, label = r.symbol, onClick = onToggle), verticalAlignment = Alignment.CenterVertically) {
            TickerBadge(r.symbol, 42.dp)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(r.symbol + if (r.short) " · short" else "", style = MaterialTheme.typography.titleSmall)
                Text(
                    if (hide) "${Holdings.pct(r.weight, false)} of holdings" else "${Fmt.qty(abs(r.qty))} @ ${Fmt.price(r.avg)}",
                    style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 1,
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                Text(Fmt.price(r.price), style = MaterialTheme.typography.titleSmall.merge(Num), modifier = Modifier.tickFlash(r.price))
                if (!hide) Text("${Fmt.signed(r.pnl ?: 0.0)} ${Holdings.pct(r.pnlPct)}", style = MaterialTheme.typography.bodySmall.merge(Num), color = tone)
            }
        }
        AnimatedVisibility(open, enter = fadeIn() + expandVertically(), exit = fadeOut() + shrinkVertically()) {
            Column(Modifier.padding(top = 12.dp)) {
                if (!hide) {
                    Detail("Market value", Fmt.money(r.value))
                    Detail("Share of holdings", Holdings.pct(r.weight, false))
                    Detail("Cost basis", Fmt.money(r.cost))
                    r.day?.let { Detail("Today", Fmt.signed(it)) }
                    Detail("Gain", "${Fmt.signed(r.pnl ?: 0.0)} ${Holdings.pct(r.pnlPct)}")
                }
                r.breakEven?.let { b -> Detail("To break even", if (b <= 0) "Above cost" else "Price up ${Holdings.pct(b, false)}") }
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SoftButton("Buy more", Modifier.weight(1f), tint = Pal.up, onClick = onBuy)
                    SoftButton("Sell", Modifier.weight(1f), tint = Pal.down, onClick = onSell)
                }
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    SoftButton("Chart", Modifier.weight(1f), onClick = onChart)
                    SoftButton("Close…", Modifier.weight(1f), tint = Pal.muted, onClick = onClose)
                }
            }
        }
    }
}

@Composable
private fun Detail(k: String, v: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
        Text(k, style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.weight(1f))
        Text(v, style = MaterialTheme.typography.bodyMedium.merge(Num))
    }
}

/** Close part or all of a position at the market price; nothing is sent until the swipe. */
@Composable
fun ClosePositionSheet(r: Holdings.Row, onDone: (String?) -> Unit) {
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    var pct by rememberSaveable(r.symbol) { mutableStateOf(100) }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<String?>(null) }
    val qty = Holdings.closeQty(r.qty, pct)
    val proceeds = r.price?.let { it * qty }
    val realized = if (r.price != null && r.avg != null) (r.price - r.avg) * qty * (if (r.short) -1 else 1) else null
    ModalBottomSheet(onDismissRequest = { if (!busy) onDone(null) }, containerColor = MaterialTheme.colorScheme.surface) {
        Column(Modifier.padding(horizontal = 20.dp).navigationBarsPadding().padding(bottom = 16.dp)) {
            Text("Close ${r.symbol}", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
            Text("${if (r.short) "Buy back" else "Sell"} at the market price on ${app.accountName}.", style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
            Spacer(Modifier.height(14.dp))
            Segmented(listOf(25, 50, 75, 100), pct, { if (it == 100) "All" else "$it%" }) { pct = it }
            Spacer(Modifier.height(14.dp))
            Detail("Shares", "${Fmt.qty(qty)} of ${Fmt.qty(abs(r.qty))}")
            proceeds?.let { Detail(if (r.short) "Estimated cost" else "Estimated proceeds", Fmt.money(it)) }
            realized?.let { Detail("Gain you would lock in", Fmt.signed(it)) }
            Text("Market orders fill at the next price, which can differ from the one shown.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 8.dp))
            if (app.live) Banner("This sends a real order with real money.", Pal.live, Modifier.padding(top = 12.dp))
            Banner(err, Pal.down, Modifier.padding(top = 12.dp))
            Spacer(Modifier.height(16.dp))
            if (busy) Box(Modifier.fillMaxWidth().height(64.dp), contentAlignment = Alignment.Center) { MiniSpinner() }
            else SwipeToConfirm("Swipe to ${if (r.short) "buy back" else "sell"} ${Fmt.qty(qty)}", if (r.short) Pal.up else Pal.down, enabled = qty > 0) {
                busy = true; err = null
                scope.launch {
                    try { Api.post("/orders", Holdings.closeOrder(app.account, r, pct)); app.version++; onDone("Order sent to close ${if (pct >= 100) "all of" else "$pct% of"} ${r.symbol}.") }
                    catch (e: ApiException) { err = e.message }
                    finally { busy = false }
                }
            }
        }
    }
}
