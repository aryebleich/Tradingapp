@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.AddAlert
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch

@Composable
fun AssetScreen(symbol: String) {
    val app = LocalApp.current
    var range by rememberSaveable(symbol) { mutableStateOf(Range.D1) }
    var scrub by remember { mutableStateOf<Int?>(null) }
    var candles by rememberSaveable { mutableStateOf(false) }
    var sma20 by rememberSaveable { mutableStateOf(false) }
    var sma50 by rememberSaveable { mutableStateOf(false) }
    var alerting by remember { mutableStateOf(false) }
    val quote = rememberLoaded(symbol, app.account, app.version, everyMs = 5_000) { Repo.quote(symbol, app.account) }
    val snap = rememberLoaded(symbol, everyMs = 15_000) { Repo.snaps(listOf(symbol))[symbol] }
    val bars = rememberLoaded(symbol, range, everyMs = if (range == Range.D1) 60_000 else 0) { Repo.bars(symbol, range) }
    val profile = rememberLoaded(symbol) { Repo.profile(symbol) }
    // WS-02: the average price and the open orders on the chart (GET /api/orders/chart).
    val layer = rememberLoaded("layer", symbol, app.account, app.version, everyMs = 20_000) { runCatching { ChartLayer.parse(Api.obj("/orders/chart?account=${java.net.URLEncoder.encode(app.account, "UTF-8")}&symbol=${java.net.URLEncoder.encode(symbol, "UTF-8")}")) }.getOrDefault(emptyList()) }
    val levels = layer.data.orEmpty().map { ChartLevel(it.price, it.label, when (it.kind) { "avg" -> Pal.warn; "buy" -> Pal.up; else -> Pal.down }) }
    val news = rememberLoaded("n:$symbol") { runCatching { Repo.news(listOf(symbol), 5) }.getOrDefault(emptyList()) }

    val q = quote.data
    val s = snap.data
    val shortcutCtx = androidx.compose.ui.platform.LocalContext.current
    LaunchedEffect(symbol) { Shortcuts.recent(shortcutCtx.applicationContext, symbol) }
    val live = rememberLive(listOf(symbol))[symbol]
    val price = live?.price ?: q?.num("price") ?: s?.price
    val series = bars.data.orEmpty()
    val closes = series.map { it.c }
    val baseline = if (range == Range.D1) s?.prevClose ?: closes.firstOrNull() else closes.firstOrNull()
    val shownPrice = scrub?.let { closes.getOrNull(it) } ?: price
    val ref = baseline
    val change = if (shownPrice != null && ref != null) shownPrice - ref else null
    val changePct = if (change != null && ref != null && ref != 0.0) change / ref * 100 else null
    val holding = q?.optJSONObject("holding")
    val qty = holding?.num("qty") ?: 0.0

    Box(Modifier.fillMaxSize()) {
        LazyColumn(contentPadding = PaddingValues(bottom = 120.dp), modifier = Modifier.fillMaxSize()) {
            item {
                BackHeader("", actions = {
                    IconButton(onClick = { alerting = true }) { Icon(Icons.Outlined.AddAlert, "Set a price alert") }
                    IconButton(onClick = { app.toggleWatch(symbol) }) {
                        val on = app.watching(symbol)
                        Icon(if (on) Icons.Filled.Star else Icons.Outlined.StarOutline, if (on) "Remove from watchlist" else "Add to watchlist", tint = if (on) Pal.warn else MaterialTheme.colorScheme.onSurface)
                    }
                }) { app.back() }
            }
            item {
                Column(Modifier.padding(horizontal = 20.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        TickerBadge(symbol, 48.dp)
                        Spacer(Modifier.width(14.dp))
                        Column(Modifier.weight(1f)) {
                            Text(symbol, style = MaterialTheme.typography.headlineSmall)
                            Text(profile.data?.name ?: if (symbol.contains('/')) "Crypto" else "", style = MaterialTheme.typography.bodyMedium, color = Pal.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    SymSteps("chart", symbol, Modifier.padding(top = 6.dp))
                    Spacer(Modifier.height(10.dp))
                    if (shownPrice == null && quote.error == null) Skeleton(Modifier.width(180.dp).height(44.dp))
                    else Box(Modifier.tickFlash(if (scrub == null) price else null).padding(horizontal = 4.dp)) { RollingMoney(shownPrice, MaterialTheme.typography.displayMedium, format = { Fmt.price(it) }) }
                    Spacer(Modifier.height(6.dp))
                    AnimatedContent(scrub, transitionSpec = { fadeIn() togetherWith fadeOut() }, label = "assetSub") { sc ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            ChangePill(changePct)
                            Spacer(Modifier.width(8.dp))
                            val label = if (sc != null) series.getOrNull(sc)?.let { Parse.chartTime(it.t, range) } ?: "" else if (range == Range.D1) "today" else "past ${range.label}"
                            Text("${Fmt.signed(change)}  $label", style = MaterialTheme.typography.bodyMedium.merge(Num), color = Pal.muted)
                        }
                    }
                    val src = q?.optString("source")?.takeIf { it.isNotBlank() }
                    val fresh = q?.optJSONObject("freshness")?.optString("label")?.takeIf { it.isNotBlank() }
                    if (live?.price != null) Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
                        LiveDot(); Spacer(Modifier.width(6.dp))
                        Text(listOfNotNull("Live", live.bid?.let { b -> live.ask?.let { a -> "bid ${Fmt.price(b)} · ask ${Fmt.price(a)}" } }, src).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = Pal.faint)
                    }
                    else if (src != null || fresh != null) Text(listOfNotNull(fresh, src).joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 6.dp))
                }
            }
            item {
                Column(Modifier.padding(horizontal = 20.dp, vertical = 14.dp)) {
                    Box(Modifier.fillMaxWidth().height(if (candles) 270.dp else 230.dp), contentAlignment = Alignment.Center) {
                        when {
                            closes.size > 1 && candles -> CandleChart(series, height = 270.dp, sma20 = sma20, sma50 = sma50, description = "$symbol candles, ${range.label}", levels = levels) { scrub = it }
                            closes.size > 1 -> TouchChart(closes, height = 230.dp, baseline = baseline, description = "$symbol price, ${range.label}", levels = levels) { scrub = it }
                            bars.busy -> Skeleton(Modifier.fillMaxWidth().height(200.dp), RoundedCornerShape(20.dp))
                            else -> Text(bars.error ?: "No chart for this range yet.", color = Pal.muted, style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                    if (levels.isNotEmpty()) Text(layer.data.orEmpty().joinToString(" · ") { it.label }, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
                    Spacer(Modifier.height(12.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        for (r in Range.entries) Pill(r.label, r == range) { range = r }
                    }
                    Spacer(Modifier.height(10.dp))
                    // Chart tools: candles with volume, and moving averages (gold 20, violet 50).
                    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Pill("Line", !candles) { candles = false }
                        Pill("Candles", candles) { candles = true }
                        if (candles) {
                            Pill("SMA 20", sma20) { sma20 = !sma20 }
                            Pill("SMA 50", sma50) { sma50 = !sma50 }
                        }
                    }
                    if (candles && scrub != null) series.getOrNull(scrub!!)?.let { b ->
                        Text(
                            "O ${Fmt.price(b.o)}  H ${Fmt.price(b.h)}  L ${Fmt.price(b.l)}  C ${Fmt.price(b.c)}  Vol ${Fmt.compact(b.v)}",
                            style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted, modifier = Modifier.padding(top = 8.dp),
                        )
                    }
                }
            }
            if (qty != 0.0) item {
                val avg = holding?.num("avgPrice")
                val value = price?.let { it * qty }
                val pl = if (avg != null && price != null) (price - avg) * qty else null
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()) {
                    Text("Your position", style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(10.dp))
                    Row {
                        Stat("Shares", Fmt.qty(qty), Modifier.weight(1f))
                        Stat("Value", if (app.hide) "••••" else Fmt.money(value), Modifier.weight(1f))
                    }
                    Row {
                        Stat("Average cost", Fmt.price(avg), Modifier.weight(1f))
                        Stat("Total return", if (app.hide) "••••" else Fmt.signed(pl), Modifier.weight(1f), color = if ((pl ?: 0.0) >= 0) Pal.up else Pal.down)
                    }
                }
            }
            item {
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()) {
                    Text("Today", style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(10.dp))
                    Row { Stat("Open", Fmt.price(s?.open), Modifier.weight(1f)); Stat("Previous close", Fmt.price(s?.prevClose), Modifier.weight(1f)) }
                    Row { Stat("High", Fmt.price(s?.high), Modifier.weight(1f)); Stat("Low", Fmt.price(s?.low), Modifier.weight(1f)) }
                    Row {
                        Stat("Volume", Fmt.compact(s?.volume), Modifier.weight(1f))
                        val b = q?.num("bid"); val a = q?.num("ask")
                        Stat("Bid / ask", if (b != null && a != null) "${Fmt.price(b)} / ${Fmt.price(a)}" else "-", Modifier.weight(1f))
                    }
                }
            }
            profile.data?.let { p -> item { About(p) } }
            val n = news.data.orEmpty()
            if (n.isNotEmpty()) {
                item { SectionTitle("News", Modifier.padding(horizontal = 20.dp).padding(top = 10.dp)) }
                n.take(4).forEach { story -> item(key = story.id) { NewsCard(story, Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) } }
            }
            item {
                Text("Information, not advice. Prices may be delayed; the label above says which.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(20.dp))
            }
        }
        // The two big actions stay under the thumb.
        Row(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth()
                .background(Brush.verticalGradient(0f to MaterialTheme.colorScheme.background.copy(alpha = 0f), 0.3f to MaterialTheme.colorScheme.background))
                .padding(top = 18.dp)
                .navigationBarsPadding().padding(horizontal = 20.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (qty > 0) GradientButton("Sell", Modifier.weight(1f), brush = Brush.linearGradient(listOf(Pal.down, Pal.down.copy(alpha = 0.8f)))) { app.trade(symbol, "sell") }
            GradientButton("Buy", Modifier.weight(1f), brush = Brush.linearGradient(listOf(Pal.up, Pal.up.copy(alpha = 0.8f)))) { app.trade(symbol, "buy") }
        }
    }
    if (alerting) AlertSheet(symbol, price) { alerting = false }
}

@Composable
private fun Stat(label: String, value: String, modifier: Modifier = Modifier, color: androidx.compose.ui.graphics.Color = MaterialTheme.colorScheme.onSurface) {
    Column(modifier.padding(vertical = 6.dp)) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = Pal.muted)
        Text(value, style = numStyle(16.sp), color = color, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun About(p: Profile) {
    var more by remember { mutableStateOf(false) }
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth().animateContentSize()) {
        Text("About", style = MaterialTheme.typography.titleMedium)
        if (p.risk != null) {
            Spacer(Modifier.height(10.dp))
            Row(Modifier.clip(RoundedCornerShape(14.dp)).background(Pal.warn.copy(alpha = 0.12f)).padding(12.dp), verticalAlignment = Alignment.Top) {
                Icon(Icons.Outlined.WarningAmber, null, tint = Pal.warn)
                Spacer(Modifier.width(10.dp))
                Text(p.risk, style = MaterialTheme.typography.bodyMedium)
            }
        }
        if (p.overview.isNotBlank()) {
            Spacer(Modifier.height(10.dp))
            Text(p.overview, style = MaterialTheme.typography.bodyMedium, maxLines = if (more) Int.MAX_VALUE else 4, overflow = TextOverflow.Ellipsis)
            Text(if (more) "Show less" else "Read more", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge, modifier = Modifier.clip(RoundedCornerShape(8.dp)).pressable { more = !more }.padding(vertical = 8.dp))
        }
        val facts = listOf("Type" to p.type, "Sector" to p.sector, "Headquarters" to p.hq).filter { it.second.isNotBlank() }
        for ((k, v) in facts) Row(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
            Text(k, style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.weight(1f))
            Text(v, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1.6f))
        }
        if (p.holdings.isNotEmpty()) {
            Spacer(Modifier.height(10.dp))
            Text(if (p.type == "Equity") "Key products" else "Holds", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
            Spacer(Modifier.height(6.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (k in p.holdings) Text(k, style = MaterialTheme.typography.labelMedium, modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(Pal.cardHi).padding(horizontal = 10.dp, vertical = 6.dp))
            }
        }
    }
}

/** A price alert for this symbol: above or below a price, set with the number pad. */
@Composable
fun AlertSheet(symbol: String, price: Double?, onClose: () -> Unit) {
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    var op by remember { mutableStateOf("above") }
    var value by remember { mutableStateOf(price?.let { String.format(java.util.Locale.US, "%.2f", it) } ?: "") }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<String?>(null) }
    ModalBottomSheet(onDismissRequest = onClose, containerColor = MaterialTheme.colorScheme.surface) {
        Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 20.dp).navigationBarsPadding()) {
            Text("Alert me when $symbol…", style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.height(14.dp))
            Segmented(listOf("above", "below"), op, { if (it == "above") "Rises above" else "Falls below" }) { op = it }
            Spacer(Modifier.height(14.dp))
            Text("$" + value.ifEmpty { "0" }, style = numStyle(42.sp, androidx.compose.ui.text.font.FontWeight.Bold), modifier = Modifier.fillMaxWidth(), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            price?.let { Text("Now ${Fmt.price(it)}", color = Pal.muted, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.fillMaxWidth(), textAlign = androidx.compose.ui.text.style.TextAlign.Center) }
            Spacer(Modifier.height(10.dp))
            Keypad { k -> value = KeyInput.press(value, k, decimals = 4, maxLen = 10) }
            Banner(err, Pal.down, Modifier.padding(top = 8.dp))
            Spacer(Modifier.height(12.dp))
            GradientButton("Save alert", enabled = (value.toDoubleOrNull() ?: 0.0) > 0, busy = busy) {
                busy = true; err = null
                scope.launch {
                    try { Repo.addAlert(symbol, op, value.toDouble()); app.version++; onClose() }
                    catch (e: ApiException) { err = e.message } finally { busy = false }
                }
            }
            Text("Alerts reach you the way you chose on the website (email, text or the bell).", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 10.dp))
        }
    }
}
