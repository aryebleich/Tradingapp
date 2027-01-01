@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.automirrored.outlined.Backspace
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import org.json.JSONObject
import kotlin.math.roundToInt

/** The number pad's typing rules, plain Kotlin (KeyInputTest). Keys: "0"-"9", ".", "⌫". */
object KeyInput {
    fun press(cur: String, key: String, decimals: Int = 2, maxLen: Int = 10): String = when (key) {
        "⌫" -> cur.dropLast(1)
        "." -> when {
            decimals == 0 || cur.contains('.') -> cur
            cur.isEmpty() -> "0."
            else -> cur + "."
        }
        else -> {
            if (key.length != 1 || !key[0].isDigit()) cur
            else if (cur.replace(".", "").length >= maxLen) cur
            else if (cur.contains('.') && cur.substringAfter('.').length >= decimals) cur
            else if (cur == "0") key
            else cur + key
        }
    }
}

/** A big, calm number pad: each key springs and ticks under the finger. */
@Composable
fun Keypad(decimal: Boolean = true, modifier: Modifier = Modifier, onKey: (String) -> Unit) {
    val rows = listOf(listOf("1", "2", "3"), listOf("4", "5", "6"), listOf("7", "8", "9"), listOf(if (decimal) "." else "", "0", "⌫"))
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        for (r in rows) Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            for (k in r) {
                Box(
                    Modifier.weight(1f).height(if (LocalCompact.current) Compact.KEY_DP.dp else 56.dp).clip(RoundedCornerShape(16.dp))
                        .then(if (k.isEmpty()) Modifier else Modifier.pressable(scaleTo = 0.9f, label = if (k == "⌫") "Delete" else k) { onKey(k) }),
                    contentAlignment = Alignment.Center,
                ) {
                    when (k) {
                        "" -> {}
                        "⌫" -> Icon(Icons.AutoMirrored.Outlined.Backspace, "Delete", tint = MaterialTheme.colorScheme.onSurface)
                        else -> Text(k, style = numStyle(26.sp, FontWeight.Medium))
                    }
                }
            }
        }
    }
}

/**
 * Slide the thumb to the end to confirm: a deliberate gesture for sending an order, so nothing is sent by a
 * stray tap. Screen readers get a plain "confirm" action instead.
 */
@Composable
fun SwipeToConfirm(text: String, color: Color, enabled: Boolean = true, modifier: Modifier = Modifier, onConfirm: () -> Unit) {
    val scope = rememberCoroutineScope()
    val x = remember { Animatable(0f) }
    val shape = RoundedCornerShape(22.dp)
    BoxWithConstraints(
        modifier.fillMaxWidth().height(64.dp).clip(shape).background(color.copy(alpha = if (enabled) 0.16f else 0.06f))
            .semantics { onClick(label = text) { if (enabled) { onConfirm() }; true } },
    ) {
        val thumb = 56.dp
        val maxPx = with(LocalDensity.current) { (maxWidth - thumb - 8.dp).toPx() }.coerceAtLeast(1f)
        val progress = (x.value / maxPx).coerceIn(0f, 1f)
        Box(Modifier.fillMaxWidth().height(64.dp).clip(shape).background(color.copy(alpha = 0.22f * progress)))
        Text(
            text, style = MaterialTheme.typography.labelLarge, color = if (enabled) color else Pal.faint, textAlign = TextAlign.Center,
            modifier = Modifier.align(Alignment.Center).graphicsLayer { alpha = 1f - progress * 1.3f },
        )
        Box(
            Modifier.padding(4.dp).offset { IntOffset(x.value.roundToInt(), 0) }.size(thumb).clip(RoundedCornerShape(18.dp)).background(if (enabled) color else Pal.faint)
                .draggable(
                    enabled = enabled,
                    orientation = Orientation.Horizontal,
                    state = rememberDraggableState { d ->
                        scope.launch { x.snapTo((x.value + d).coerceIn(0f, maxPx)) }
                    },
                    onDragStopped = {
                        if (x.value > maxPx * 0.85f) {
                            x.animateTo(maxPx, tween(120)); onConfirm()
                        } else x.animateTo(0f, spring(dampingRatio = 0.6f, stiffness = Spring.StiffnessMedium))
                    },
                ),
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.AutoMirrored.Filled.ArrowForward, null, tint = Color.White) }
    }
}

private enum class Step { Edit, Review, Done }
private enum class Field { Amount, Limit, Stop, Trail, Tp, Sl }

/** The order ticket, as a sheet over any screen. */
@Composable
fun TradeSheet(t: Ticket, onClose: () -> Unit) {
    val app = LocalApp.current
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(onDismissRequest = onClose, sheetState = sheet, containerColor = MaterialTheme.colorScheme.surface, dragHandle = {
        Box(Modifier.padding(top = 10.dp, bottom = 4.dp).size(40.dp, 5.dp).clip(CircleShape).background(Pal.faint.copy(alpha = 0.5f)))
    }) {
        var symbol by remember { mutableStateOf(t.symbol) }
        if (symbol == null) SymbolPicker { symbol = it; app.prefs.remember(it) }
        else OrderTicket(symbol!!, t.side, onChange = { symbol = null }, onClose = onClose)
    }
}

@Composable
private fun SymbolPicker(onPick: (String) -> Unit) {
    val app = LocalApp.current
    var q by remember { mutableStateOf("") }
    val hits = rememberLoaded(q) { if (q.isEmpty()) emptyList() else { kotlinx.coroutines.delay(250); runCatching { Repo.search(q) }.getOrDefault(emptyList()) } }
    Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 24.dp).navigationBarsPadding()) {
        Text("What would you like to trade?", style = MaterialTheme.typography.headlineSmall)
        Spacer(Modifier.height(14.dp))
        OutlinedTextField(
            q, { q = it.uppercase().filter { c -> c.isLetterOrDigit() || c == '.' || c == '/' }.take(12) },
            placeholder = { Text("Symbol or company, e.g. AAPL") }, leadingIcon = { Icon(Icons.Outlined.Search, null) }, singleLine = true,
            shape = RoundedCornerShape(16.dp), colors = fieldColors(), modifier = Modifier.fillMaxWidth(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
        )
        Spacer(Modifier.height(8.dp))
        if (q.isNotBlank()) ListRow(q, "Trade $q", symbol = q, onClick = { onPick(q) })
        for (h in hits.data.orEmpty().filter { it.symbol != q }.take(6)) ListRow(h.symbol, h.name, symbol = h.symbol, onClick = { onPick(h.symbol) })
        if (q.isBlank()) {
            val picks = (app.prefs.recent + app.watch).distinct().take(9)
            Text("Recent and watchlist", style = MaterialTheme.typography.labelMedium, color = Pal.muted, modifier = Modifier.padding(vertical = 8.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                for (s in picks) Pill(s, false) { onPick(s) }
            }
        }
    }
}

@Composable
internal fun OrderTicket(symbol: String, side0: String, onChange: () -> Unit, onClose: () -> Unit) {
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    var side by remember { mutableStateOf(side0) }
    var type by remember { mutableStateOf("market") }
    var dollars by remember { mutableStateOf(true) }
    var amount by remember { mutableStateOf("") }
    var limit by remember { mutableStateOf("") }
    var stop by remember { mutableStateOf("") }
    var trail by remember { mutableStateOf("") }
    var tp by remember { mutableStateOf("") }
    var sl by remember { mutableStateOf("") }
    var bracket by remember { mutableStateOf(false) }
    // Which number the keypad types into.
    var focus by remember { mutableStateOf(Field.Amount) }
    var gtc by remember { mutableStateOf(false) }
    var step by remember { mutableStateOf(Step.Edit) }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<String?>(null) }
    var result by remember { mutableStateOf<JSONObject?>(null) }
    val live = app.live
    val q = rememberLoaded(symbol, app.account, side, everyMs = 5000) { Repo.quote(symbol, app.account, side) }
    val acctLight = rememberLoaded(app.account) { Api.obj("/account?account=${app.account}&light=1") }
    val cashNow = acctLight.data?.num("cash")
    val templates = rememberLoaded("brackets") { Brackets.parse(Api.obj("/brackets")) }
    val card = rememberLoaded("card", symbol) { if (symbol.contains('/')) null else Api.obj("/stock/${java.net.URLEncoder.encode(symbol, "UTF-8")}/card") }
    var picked by remember { mutableStateOf<String?>(null) }
    var note by remember { mutableStateOf<String?>(null) }
    val quote = q.data
    val livePx = rememberLive(listOf(symbol))[symbol]?.price
    val price = livePx ?: quote?.num("price")
    val held = quote?.optJSONObject("holding")?.num("available") ?: 0.0
    val types = OrderForm.typesFor(app.account)
    LaunchedEffect(app.account) { if (type !in types) type = "market"; if (!OrderForm.bracketFor(app.account, side)) bracket = false }
    LaunchedEffect(side) { if (!OrderForm.bracketFor(app.account, side)) bracket = false; picked = null; note = null }
    val byDollars = dollars && type == "market" && !bracket
    val amt = amount.toDoubleOrNull() ?: 0.0
    val lim = limit.toDoubleOrNull(); val stp = stop.toDoubleOrNull(); val trl = trail.toDoubleOrNull()
    val tpv = tp.toDoubleOrNull(); val slv = sl.toDoubleOrNull()
    val px = when (type) { "limit", "stop_limit" -> lim; "stop" -> stp; else -> price }
    val estimate = when { px == null || px <= 0 -> null; byDollars -> amt / px; else -> amt * px }
    val sideColor = if (side == "buy") Pal.up else Pal.down
    val problem = OrderForm.problem(type, side, byDollars, amt, lim, stp, trl, bracket, tpv, slv)
    val valid = problem == null && !(side == "sell" && !byDollars && amt > held + 1e-9 && held > 0)
    val fmt2 = { v: Double -> String.format(java.util.Locale.US, "%.2f", v) }
    LaunchedEffect(type) {
        if (type != "market") dollars = false
        if (OrderForm.needsLimit(type) && limit.isBlank() && price != null) limit = fmt2(price)
        if (OrderForm.needsStop(type) && stop.isBlank() && price != null) stop = fmt2(if (side == "sell") price * 0.95 else price * 1.02)
        if (type == "trailing_stop" && trail.isBlank()) trail = "5"
        focus = Field.Amount
    }
    LaunchedEffect(bracket) {
        if (bracket) { dollars = false; if (price != null) { if (tp.isBlank()) tp = fmt2(if (side == "buy") price * 1.10 else price * 0.90); if (sl.isBlank()) sl = fmt2(if (side == "buy") price * 0.95 else price * 1.05) } }
        focus = Field.Amount
    }

    AnimatedContent(step, transitionSpec = {
        if (targetState.ordinal > initialState.ordinal) (slideInHorizontally { it / 3 } + fadeIn()) togetherWith (slideOutHorizontally { -it / 3 } + fadeOut())
        else (slideInHorizontally { -it / 3 } + fadeIn()) togetherWith (slideOutHorizontally { it / 3 } + fadeOut())
    }, label = "ticket") { st ->
        // Terminal layout: the Review button stays pinned under the scrolling ticket, so it is always in reach.
        val pinReview = LocalCompact.current && st == Step.Edit
        Column(Modifier.fillMaxWidth().navigationBarsPadding()) {
        Column(Modifier.weight(1f, fill = false).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = if (pinReview) 8.dp else 16.dp)) {
            // Header: the symbol, its live price and the account.
            Row(verticalAlignment = Alignment.CenterVertically) {
                Row(Modifier.weight(1f).pressable(enabled = st == Step.Edit, label = "Change symbol", onClick = onChange), verticalAlignment = Alignment.CenterVertically) {
                    TickerBadge(symbol, 42.dp)
                    Spacer(Modifier.width(12.dp))
                    Column {
                        Text(symbol, style = MaterialTheme.typography.titleLarge)
                        Text(quote?.optJSONObject("session")?.optString("label")?.takeIf { it.isNotBlank() } ?: quote?.optString("source") ?: "Loading the price…", style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 1)
                    }
                }
                Column(horizontalAlignment = Alignment.End) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (livePx != null) { LiveDot(); Spacer(Modifier.width(6.dp)) }
                        Box(Modifier.tickFlash(price).padding(horizontal = 4.dp)) { RollingMoney(price, MaterialTheme.typography.titleLarge, format = { Fmt.price(it) }) }
                    }
                    Tag(if (app.account == "paper") "Paper" else if (live) "Live money" else app.accountName, if (app.account == "paper") Pal.paper else if (live) Pal.live else Pal.muted)
                }
            }
            Spacer(Modifier.height(if (LocalCompact.current) 8.dp else 16.dp))
            when (st) {
                Step.Edit -> {
                    val upC = Pal.up; val downC = Pal.down
                    Segmented(listOf("buy", "sell"), side, { it.replaceFirstChar { c -> c.uppercase() } }, accent = { if (it == "buy") upC else downC }) { side = it; err = null }
                    // PRO-12: the website's saved orders; tap one to fill the ticket, or save this one.
                    SavedOrdersRow(app.version, canWalk = app.account == "paper", exitsNow = bracket && side == "buy", walkable = type == "limit" && !bracket,
                        onUse = { p ->
                            val f = SavedOrders.apply(p, price, acctLight.data?.num("equity") ?: 0.0, types, OrderForm.bracketFor(app.account, p.side), cashNow)
                            if (f.note != null && f.amount.isEmpty() && f.tp.isEmpty()) f.note
                            else if (f.walk) { onClose(); app.open(Screen.WalkOrder(symbol)); null }
                            else {
                                side = f.side; type = f.type; dollars = f.dollars; amount = f.amount; gtc = f.gtc; err = null
                                if (f.trail.isNotEmpty()) trail = f.trail
                                bracket = f.bracket; if (f.bracket) { tp = f.tp; sl = f.sl }
                                if (f.type == "limit" || f.type == "stop_limit") price?.let { limit = fmt2(it) }
                                f.note ?: SavedOrders.text(p)
                            }
                        },
                        draft = { name, risk, walk -> SavedOrders.fromTicket(name, side, type, byDollars, amt, trl, gtc, bracket, if (type == "limit") lim ?: price else price, tpv, slv, risk, walk) })
                    Spacer(Modifier.height(if (LocalCompact.current) 6.dp else 12.dp))
                    // Order type: every type the account takes, in one swipeable row.
                    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (t in types) Pill(OrderForm.label(t), type == t) { type = t; err = null }
                    }
                    if (type == "market" && !bracket) {
                        Spacer(Modifier.height(if (LocalCompact.current) 4.dp else 10.dp))
                        Segmented(listOf(true, false), dollars, { if (it) "Dollars" else "Shares" }, Modifier.fillMaxWidth()) { dollars = it; amount = "" }
                    }
                    val tight = LocalCompact.current
                    Spacer(Modifier.height(if (tight) 10.dp else 18.dp))
                    // The amount being typed, large.
                    val amountActive = focus == Field.Amount
                    val amountText = (if (byDollars) "$" else "") + amount.ifEmpty { "0" } + (if (!byDollars) " sh" else "")
                    val estimateText = when {
                        estimate == null -> if (byDollars) "Amount in dollars" else "Number of shares"
                        byDollars -> "≈ ${Fmt.qty(Math.round(estimate * 10000) / 10000.0)} shares"
                        else -> "≈ ${Fmt.money(estimate)}"
                    }
                    val amountBox = Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(if (amountActive) sideColor.copy(alpha = 0.08f) else Color.Transparent)
                        .pressable(scaleTo = 0.99f) { focus = Field.Amount }
                    if (tight) {
                        // Terminal layout: the amount and its estimate on one line.
                        Row(amountBox.padding(horizontal = 16.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(amountText, style = numStyle(34.sp, FontWeight.Bold), color = if (amount.isEmpty()) Pal.faint else MaterialTheme.colorScheme.onSurface, maxLines = 1, modifier = Modifier.weight(1f))
                            Text(estimateText, style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 2)
                        }
                    } else Column(amountBox.padding(vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(amountText, style = numStyle(46.sp, FontWeight.Bold), color = if (amount.isEmpty()) Pal.faint else MaterialTheme.colorScheme.onSurface, maxLines = 1)
                        Text(estimateText, style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
                    }
                    // The prices this type needs; tap one and the keypad types into it.
                    val priceRow = @Composable { f: Field, label: String, value: String, suffix: Boolean ->
                        Spacer(Modifier.height(8.dp))
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(if (focus == f) MaterialTheme.colorScheme.primary.copy(alpha = 0.10f) else Pal.cardHi)
                                .pressable(scaleTo = 0.99f, label = label) { focus = f }.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(label, style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.weight(1f))
                            Text(if (suffix) value.ifEmpty { "0" } + "%" else "$" + value.ifEmpty { "0" }, style = numStyle(20.sp))
                        }
                    }
                    if (OrderForm.needsStop(type)) priceRow(Field.Stop, "Stop price", stop, false)
                    if (OrderForm.needsLimit(type)) priceRow(Field.Limit, "Limit price", limit, false)
                    if (type == "trailing_stop") priceRow(Field.Trail, "Trail", trail, true)
                    if (OrderForm.bracketFor(app.account, side) && (type == "market" || type == "limit")) {
                        Spacer(Modifier.height(8.dp))
                        Pill(if (bracket) "Take-profit and stop-loss: on" else "Add take-profit and stop-loss", bracket) { bracket = !bracket }
                        if (bracket) {
                            val (list, examples) = templates.data ?: (emptyList<Brackets.Template>() to false)
                            if (list.isNotEmpty()) {
                                Spacer(Modifier.height(8.dp))
                                Text(if (examples) "Templates (examples: save your own on the website)" else "Your templates", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
                                Row(Modifier.horizontalScroll(rememberScrollState()).padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    for (tpl in list) Pill(tpl.name, picked == tpl.name) {
                                        val entry = if (type == "limit") lim ?: price else price
                                        val eq = acctLight.data?.num("equity") ?: 0.0
                                        val plan = Brackets.planOf(tpl, entry, side, eq, cashNow ?: 0.0)
                                        if (plan == null) { note = "Waiting for a price."; return@Pill }
                                        picked = tpl.name; tp = fmt2(plan.target); sl = fmt2(plan.stop)
                                        if (plan.qty != null && plan.qty > 0) { dollars = false; amount = plan.qty.toString() }
                                        note = Brackets.describe(tpl) + when {
                                            plan.qty == 0 -> ". Not enough cash for one share at this risk."
                                            plan.capped -> ". Shares limited to the cash you have."
                                            plan.qty != null -> ". ${plan.qty} shares."
                                            else -> "."
                                        }
                                    }
                                }
                                note?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 4.dp)) }
                            }
                            priceRow(Field.Tp, "Take-profit at", tp, false)
                            priceRow(Field.Sl, "Stop-loss at", sl, false)
                            Brackets.outcome(if (type == "limit") lim else price, slv, tpv, amt, side)?.let { o ->
                                Text("If it reaches the stop: about −${Fmt.money(o.loss)}. At the target: about +${Fmt.money(o.gain)} (1 : ${"%.1f".format(o.rr)}). Before costs; a stop can fill lower in a fast market.",
                                    style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
                            }
                        }
                    }
                    if (type != "market" || bracket) {
                        Spacer(Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Pill("Today only", !gtc) { gtc = false }
                            Pill("Until cancelled", gtc) { gtc = true }
                        }
                    }
                    Spacer(Modifier.height(if (LocalCompact.current) 4.dp else 10.dp))
                    // Quick amounts.
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (byDollars && side == "buy") {
                            for (v in listOf(100, 500, 1000)) Pill("$${v}", false) { amount = v.toString(); focus = Field.Amount }
                            cashNow?.takeIf { it > 1 }?.let { c -> Pill("Max", false) { amount = String.format(java.util.Locale.US, "%.2f", Math.floor(c * 100) / 100); focus = Field.Amount } }
                        }
                        if (side == "sell" && held > 0) Pill("Sell all ${Fmt.qty(held)}", false) { dollars = false; amount = Fmt.qty(held); focus = Field.Amount }
                    }
                    Spacer(Modifier.height(if (LocalCompact.current) 4.dp else 10.dp))
                    Keypad(decimal = true) { k ->
                        when (focus) {
                            Field.Amount -> amount = KeyInput.press(amount, k, decimals = if (byDollars) 2 else if (bracket) 0 else 6, maxLen = 10)
                            Field.Limit -> limit = KeyInput.press(limit, k, decimals = 4, maxLen = 10)
                            Field.Stop -> stop = KeyInput.press(stop, k, decimals = 4, maxLen = 10)
                            Field.Trail -> trail = KeyInput.press(trail, k, decimals = 2, maxLen = 5)
                            Field.Tp -> tp = KeyInput.press(tp, k, decimals = 4, maxLen = 10)
                            Field.Sl -> sl = KeyInput.press(sl, k, decimals = 4, maxLen = 10)
                        }
                    }
                    Spacer(Modifier.height(if (LocalCompact.current) 6.dp else 12.dp))
                    Text(OrderForm.explain(type, side) + if (bracket) " The take-profit and stop-loss orders wait together; when one fills, the other is cancelled." else "", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                    if (amt > 0 && problem != null) Text(problem, style = MaterialTheme.typography.bodySmall, color = Pal.down, modifier = Modifier.padding(top = 4.dp))
                    if (live) Text("This account uses real money.", color = Pal.live, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold)
                    q.error?.let { Banner(it, Pal.down, Modifier.padding(top = 8.dp)) }
                    Banner(EarningsSoon.warning(symbol, card.data?.optJSONObject("nextEarnings"), side, bracket, OrderForm.needsStop(type) || type == "trailing_stop"), Color(0xFFF59E0B), Modifier.padding(top = 8.dp))
                    Spacer(Modifier.height(if (LocalCompact.current) 6.dp else 12.dp))
                    if (!pinReview) GradientButton("Review order", enabled = valid) { step = Step.Review }
                }
                Step.Review -> {
                    val what = if (byDollars) "${Fmt.money(amt)} of $symbol" else "${Fmt.qty(amt)} shares of $symbol"
                    Text("${side.replaceFirstChar { it.uppercase() }} $what", style = MaterialTheme.typography.headlineSmall)
                    Spacer(Modifier.height(14.dp))
                    Glass(Modifier.fillMaxWidth(), padding = 16.dp) {
                        ReviewLine("Order", OrderForm.summary(type, lim, stp, trl, gtc))
                        if (bracket) { ReviewLine("Take-profit", Fmt.price(tpv)); ReviewLine("Stop-loss", Fmt.price(slv)) }
                        ReviewLine("Price now", Fmt.price(price))
                        quote?.let { qq -> val b = qq.num("bid"); val a = qq.num("ask"); if (b != null && a != null) ReviewLine("Bid / ask", "${Fmt.price(b)} / ${Fmt.price(a)}") }
                        ReviewLine(if (byDollars) "Estimated shares" else "Estimated value", estimate?.let { if (byDollars) Fmt.qty(Math.round(it * 10000) / 10000.0) else Fmt.money(it) } ?: "-")
                        ReviewLine("Account", app.acct?.optString("name") ?: "Paper account")
                        if (quote?.optJSONObject("session")?.optBoolean("open") == false && !symbol.contains('/')) ReviewLine("Market", "Closed: market orders run at the next open")
                    }
                    RiskPreview(
                        app.account, symbol, side, byDollars, amt,
                        price = if (type == "market" || type == "trailing_stop") null else px,
                        stop = if (bracket) slv else null,
                        target = if (bracket) tpv else null, modifier = Modifier.padding(top = 12.dp),
                    )
                    Banner(EarningsSoon.warning(symbol, card.data?.optJSONObject("nextEarnings"), side, bracket, OrderForm.needsStop(type) || type == "trailing_stop"), Color(0xFFF59E0B), Modifier.padding(top = 12.dp))
                    if (live) Banner("This sends a real order with real money.", Pal.live, Modifier.padding(top = 12.dp))
                    Banner(err, Pal.down, Modifier.padding(top = 12.dp))
                    Spacer(Modifier.height(18.dp))
                    if (busy) Box(Modifier.fillMaxWidth().height(64.dp), contentAlignment = Alignment.Center) { MiniSpinner() }
                    else SwipeToConfirm("Swipe to ${if (side == "buy") "buy" else "sell"}", sideColor) {
                        busy = true; err = null
                        scope.launch {
                            try {
                                val body = OrderForm.body(app.account, symbol, side, type, byDollars, amt, lim, stp, trl, gtc, bracket, tpv, slv)
                                result = Api.post("/orders", body)
                                app.version++
                                step = Step.Done
                            } catch (e: ApiException) { err = e.message } finally { busy = false }
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                    Text("Edit order", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).pressable { step = Step.Edit }.padding(12.dp))
                }
                Step.Done -> {
                    val pop = remember { Animatable(0.4f) }
                    LaunchedEffect(Unit) { pop.animateTo(1f, spring(dampingRatio = 0.45f, stiffness = Spring.StiffnessLow)) }
                    Column(Modifier.fillMaxWidth().padding(vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Box(Modifier.size(88.dp).scale(pop.value).clip(CircleShape).background(sideColor), contentAlignment = Alignment.Center) {
                            Icon(Icons.Filled.Check, null, tint = Color.White, modifier = Modifier.size(48.dp))
                        }
                        Spacer(Modifier.height(18.dp))
                        Text("Order sent", style = MaterialTheme.typography.headlineMedium)
                        val r = result
                        Text(
                            "Status: ${r?.optString("status")?.ifBlank { null } ?: "accepted"}" + (r?.num("price")?.let { " at ${Fmt.price(it)}" } ?: ""),
                            color = Pal.muted, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center,
                        )
                        Spacer(Modifier.height(24.dp))
                        GradientButton("Done") { onClose() }
                        Spacer(Modifier.height(8.dp))
                        SoftButton("See activity", Modifier.fillMaxWidth()) { app.stack.clear(); app.tab = Tab.Activity; onClose() }
                    }
                }
            }
        }
        if (pinReview) GradientButton("Review order", Modifier.padding(horizontal = 20.dp).padding(bottom = 12.dp), enabled = valid) { step = Step.Review }
        }
    }
}

@Composable
private fun ReviewLine(label: String, value: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Text(label, color = Pal.muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
        Text(value, style = MaterialTheme.typography.bodyMedium.merge(Num), fontWeight = FontWeight.SemiBold, textAlign = TextAlign.End, modifier = Modifier.weight(1.4f))
    }
}
