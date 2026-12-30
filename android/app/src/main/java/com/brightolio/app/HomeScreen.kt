@file:OptIn(ExperimentalMaterial3Api::class)

package com.brightolio.app

import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.AddShoppingCart
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.material.icons.outlined.RemoveShoppingCart
import androidx.compose.material.icons.outlined.School
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.IconButton
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalTime

private enum class HistRange(val label: String, val days: Int) { W1("1W", 7), M1("1M", 31), M3("3M", 92), Y1("1Y", 366), ALL("All", Int.MAX_VALUE) }

private val MIX = listOf(Color(0xFF2F6BFF), Color(0xFF13B5D6), Color(0xFF8B5CF6), Color(0xFFF59E0B), Color(0xFFEC4899), Color(0xFF22C55E))

@Composable
fun HomeScreen(pad: PaddingValues) {
    val app = LocalApp.current
    val acct = rememberLoaded(app.account, app.version, everyMs = 30_000, cache = "account:${app.account}") { Repo.account(app.account) }
    WatchHeld(acct, app.account) // POS-07: a closed position leaves the list at once
    val watch = app.watch.take(5)
    val snaps = rememberLoaded(watch.joinToString(), everyMs = 15_000, cache = "snaps:${watch.joinToString()}") { Repo.snaps(watch) }
    val inboxCount = rememberLoaded("inboxCount", app.version, app.stack.size, everyMs = 60_000) { runCatching { Api.obj("/inbox/count").optInt("unread") }.getOrNull() }
    val live = rememberLive(watch)
    val sparks = rememberLoaded(watch.joinToString(), cache = "sparks:${watch.joinToString()}") { runCatching { Repo.sparks(watch) }.getOrDefault(emptyMap()) }
    val news = rememberLoaded("home-news", cache = "home-news") { runCatching { Repo.news(limit = 4) }.getOrDefault(emptyList()) }
    var picking by remember { mutableStateOf(false) }
    val list = rememberLazyListState()

    PullToRefreshBox(
        isRefreshing = acct.busy && acct.data != null,
        onRefresh = { acct.refresh(); snaps.refresh(); sparks.refresh(); news.refresh() },
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(state = list, contentPadding = pad, modifier = Modifier.fillMaxSize()) {
            item {
                TabHeader(greeting(), "Brightolio", beta = Beta.parse(app.user)) {
                    val unread = inboxCount.data ?: 0
                    IconButton(onClick = { app.open(Screen.Inbox) }) {
                        BadgedBox(badge = { if (unread > 0) Badge { Text(if (unread > 99) "99+" else unread.toString()) } }) {
                            Icon(Icons.Outlined.Notifications, if (unread > 0) "Updates, $unread unread" else "Updates")
                        }
                    }
                    IconButton(onClick = { app.open(Screen.Search) }) { Icon(Icons.Outlined.Search, "Search") }
                }
            }
            item { BetaMessage(Beta.parse(app.user), app.prefs, Modifier.padding(horizontal = 20.dp, vertical = 4.dp)) }
            TwoStep.notice(app.user)?.let { n -> item { Banner(n, Pal.live, Modifier.padding(horizontal = 20.dp, vertical = 4.dp).pressable(label = "Account & security") { app.open(Screen.Security) }) } }
            item { Hero(acct, onPick = { picking = true }) }
            item {
                Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 18.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                    ActionDisc(Icons.Outlined.AddShoppingCart, "Buy", tint = Pal.up) { app.trade(null, "buy") }
                    ActionDisc(Icons.Outlined.RemoveShoppingCart, "Sell", tint = Pal.down) { app.trade(acct.data?.positions?.firstOrNull()?.symbol, "sell") }
                    ActionDisc(Icons.Outlined.NotificationsNone, "Alerts") { app.tab = Tab.Activity }
                    ActionDisc(Icons.Outlined.Search, "Search", tint = MaterialTheme.colorScheme.secondary) { app.open(Screen.Search) }
                    val open = web()
                    ActionDisc(Icons.Outlined.School, "Learn", tint = Pal.paper) { open("/app#/learn") }
                }
            }
            item {
                val openWeb = web()
                BriefingCard { k -> when (k) { "approve" -> app.open(Screen.Strategies); "holdings" -> app.open(Screen.Performance); else -> openWeb("/app#/active") } }
            }
            val a = acct.data
            if (a != null && (a.positions.isNotEmpty() || (a.cash ?: 0.0) > 0)) item { Mix(a, app.hide) }
            item { DayCard() }
            item { SectionTitle("Your positions", Modifier.padding(horizontal = 20.dp), action = if (a?.positions?.isNotEmpty() == true) "All" else null) { app.stack.clear(); app.tab = Tab.Activity } }
            when {
                a == null && acct.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(3) } }
                a == null -> item { Box(Modifier.padding(20.dp)) { Problem(acct.error ?: "", acct::refresh) } }
                a.positions.isEmpty() -> item {
                    Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()) {
                        Empty(Icons.Outlined.AccountBalanceWallet, "Nothing here yet", "Buy your first investment. A fund like SPY (the S&P 500) is a common first choice.", "Buy SPY") { app.trade("SPY") }
                    }
                }
                else -> item {
                    Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth(), padding = 8.dp) {
                        a.positions.forEach { p -> PositionRow(p, app.hide) { app.asset(p.symbol) } }
                    }
                }
            }
            item { SectionTitle("Watchlist", Modifier.padding(horizontal = 20.dp).padding(top = 14.dp), "See all") { app.open(Screen.Watchlist) } }
            item {
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth(), padding = 8.dp) {
                    if (watch.isEmpty()) Empty(Icons.Outlined.StarOutline, "No symbols yet", "Tap the star on any stock or fund to follow it here.")
                    for (s in watch) QuoteRow(s, LiveParse.withLive(snaps.data?.get(s), live[s]), sparks.data?.get(s)) { app.asset(s) }
                }
            }
            val n = news.data.orEmpty()
            if (n.isNotEmpty()) {
                item { SectionTitle("Market news", Modifier.padding(horizontal = 20.dp).padding(top = 14.dp), "More") { app.open(Screen.News) } }
                items(n.take(3), key = { it.id }) { NewsCard(it, Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) }
            }
            item { Spacer(Modifier.height(12.dp)) }
        }
    }
    if (picking) AccountSheet { picking = false }
}

private fun greeting(): String = when (LocalTime.now().hour) { in 5..11 -> "Good morning"; in 12..17 -> "Good afternoon"; else -> "Good evening" }

@Composable
private fun Hero(acct: Loaded<Account>, onPick: () -> Unit) {
    val app = LocalApp.current
    val a = acct.data
    var range by rememberSaveable { mutableStateOf(HistRange.ALL) }
    var scrub by remember { mutableStateOf<Int?>(null) }
    val hist = a?.history.orEmpty().let { h -> if (range == HistRange.ALL || h.size < 2) h else h.filter { it.first >= System.currentTimeMillis() - range.days * 86_400_000L }.ifEmpty { h.takeLast(2) } }
    val values = hist.map { it.second }
    // "Choose what this shows" (MOBILE-37): all accounts or a group instead of the account in view.
    val sc = app.hdrScope
    val comb = rememberLoaded(sc, app.version, everyMs = 30_000) { if (sc == "view") null else TopBar.figure(sc, Api.obj("/combined?view=" + java.net.URLEncoder.encode(sc, "UTF-8") + "&history=0")) }
    val fig = comb.data.takeIf { sc != "view" }
    val shown = fig?.value ?: scrub?.let { values.getOrNull(it) } ?: a?.equity
    Column(Modifier.padding(horizontal = 20.dp)) {
        Row(Modifier.clip(RoundedCornerShape(12.dp)).pressable(label = "Change account", onClick = onPick).padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            if (fig != null) {
                Text(fig.label, style = MaterialTheme.typography.labelLarge, color = Pal.muted)
                Spacer(Modifier.width(6.dp))
                Tag(if (fig.live) "Live money" else "Test money", if (fig.live) Pal.live else Pal.muted)
            } else {
                Text(if (app.account == "paper") "Practice portfolio" else app.accountName, style = MaterialTheme.typography.labelLarge, color = Pal.muted)
                Spacer(Modifier.width(6.dp))
                Tag(if (app.account == "paper") "Paper" else if (app.live) "Live money" else "Test money", if (app.account == "paper") Pal.paper else if (app.live) Pal.live else Pal.muted)
            }
            Icon(Icons.Filled.KeyboardArrowDown, null, tint = Pal.muted)
        }
        Spacer(Modifier.height(4.dp))
        if (fig != null) {
            RollingMoney(fig.value, MaterialTheme.typography.displayLarge, hidden = app.hide)
            Spacer(Modifier.height(6.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                ChangePill(fig.todayPct)
                Spacer(Modifier.width(8.dp))
                Text(if (app.hide) "Today" else "${Fmt.signed(fig.today)} today", style = MaterialTheme.typography.bodyMedium.merge(Num), color = Pal.muted)
            }
            Spacer(Modifier.height(6.dp))
            Text("Adds up ${fig.accounts} account${if (fig.accounts == 1) "" else "s"}; real money and test money are never added together. Tap the name to change.", style = MaterialTheme.typography.bodySmall, color = Pal.faint)
            return@Column
        }
        if (a == null && acct.error == null) Skeleton(Modifier.width(220.dp).height(48.dp))
        else RollingMoney(shown, MaterialTheme.typography.displayLarge, hidden = app.hide)
        Spacer(Modifier.height(6.dp))
        AnimatedContent(scrub != null, transitionSpec = { fadeIn() togetherWith fadeOut() }, label = "heroSub") { scrubbing ->
            if (scrubbing) {
                val i = scrub ?: 0
                val t = hist.getOrNull(i)?.first ?: 0L
                Text(if (t > 1_000_000L) Parse.chartTime(t, Range.Y1) else "", style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
            } else Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    ChangePill(a?.dayPct)
                    Spacer(Modifier.width(8.dp))
                    Text(if (app.hide) "Today" else "${Fmt.signed(a?.day)} today", style = MaterialTheme.typography.bodyMedium.merge(Num), color = Pal.muted)
                }
                if (!app.hide && a?.total != null) {
                    Spacer(Modifier.height(4.dp))
                    Text(
                        "${Fmt.signed(a.total)} ${Fmt.pct(a.totalPct)} all time", style = MaterialTheme.typography.bodyMedium.merge(Num),
                        color = if ((a.total ?: 0.0) >= 0) Pal.up else Pal.down, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        Spacer(Modifier.height(14.dp))
        if (values.size > 1) {
            TouchChart(values, height = 190.dp, baseline = values.first(), description = "Portfolio value over time") { scrub = it }
            Spacer(Modifier.height(10.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                for (r in HistRange.entries) Pill(r.label, r == range) { range = r }
            }
        } else if (a != null) {
            Text("Your value line starts after your first day.", style = MaterialTheme.typography.bodySmall, color = Pal.faint)
        }
    }
}

/** Cash and the largest holdings as a ring with a legend. */
@Composable
private fun Mix(a: Account, hidden: Boolean) {
    val total = (a.cash ?: 0.0) + a.invested
    if (total <= 0) return
    val top = a.positions.filter { (it.value ?: 0.0) > 0 }.sortedByDescending { it.value }.take(5)
    val other = a.invested - top.sumOf { it.value ?: 0.0 }
    val parts = buildList {
        top.forEachIndexed { i, p -> add(Triple(p.symbol, p.value ?: 0.0, MIX[i % MIX.size])) }
        if (other > 0.5) add(Triple("Other", other, Color(0xFF64748B)))
        if ((a.cash ?: 0.0) > 0) add(Triple("Cash", a.cash ?: 0.0, Pal.faint))
    }
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Portfolio mix", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            val app = LocalApp.current
            Text("X-ray", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.clip(RoundedCornerShape(10.dp)).pressable(label = "Open Portfolio X-ray") { app.open(Screen.Xray) }.padding(horizontal = 8.dp, vertical = 4.dp))
        }
        Spacer(Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(contentAlignment = Alignment.Center) {
                Donut(parts.map { it.second to it.third }, Modifier.size(116.dp))
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("Invested", style = MaterialTheme.typography.labelSmall, color = Pal.muted)
                    Text(String.format(java.util.Locale.US, "%.0f%%", a.invested / total * 100), style = numStyle(18.sp))
                }
            }
            Spacer(Modifier.width(18.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for ((name, v, c) in parts) Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(10.dp).clip(CircleShape).background(c))
                    Spacer(Modifier.width(8.dp))
                    Text(name, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f), maxLines = 1)
                    Text(if (hidden) "•••" else String.format(java.util.Locale.US, "%.1f%%", v / total * 100), style = MaterialTheme.typography.bodyMedium.merge(Num), color = Pal.muted)
                }
            }
        }
    }
}

@Composable
fun PositionRow(p: Position, hidden: Boolean, onClick: () -> Unit) {
    val pct = p.pnl?.let { pl -> p.value?.let { v -> (v - pl).takeIf { it != 0.0 }?.let { pl / it * 100 } } }
    ListRow(p.symbol, "${Fmt.qty(p.qty)} shares · avg ${Fmt.price(p.avg)}", Modifier.padding(horizontal = 10.dp), symbol = p.symbol, onClick = onClick) {
        Column(horizontalAlignment = Alignment.End) {
            Text(if (hidden) "••••" else Fmt.money(p.value), style = MaterialTheme.typography.titleMedium.merge(Num))
            Text(
                if (hidden) Fmt.pct(pct) else "${Fmt.signed(p.pnl)} ${Fmt.pct(pct)}".trim(),
                style = MaterialTheme.typography.bodySmall.merge(Num), color = if ((p.pnl ?: 0.0) >= 0) Pal.up else Pal.down,
            )
        }
    }
}

/** A watchlist row: badge, symbol, today's line, price and change. */
@Composable
fun QuoteRow(symbol: String, snap: Snap?, spark: List<Double>?, modifier: Modifier = Modifier, onClick: () -> Unit) {
    ListRow(symbol, snap?.let { if (it.changePct == null) "Last price" else "Today" } ?: "", modifier.padding(horizontal = 10.dp), symbol = symbol, onClick = onClick) {
        if (spark != null && spark.size > 1) {
            Sparkline(spark, Modifier.width(64.dp).height(30.dp), baseline = snap?.prevClose)
            Spacer(Modifier.width(12.dp))
        }
        Column(horizontalAlignment = Alignment.End) {
            if (snap == null) { Skeleton(Modifier.width(64.dp).height(16.dp)); Spacer(Modifier.height(4.dp)); Skeleton(Modifier.width(48.dp).height(14.dp)) }
            else {
                Box(Modifier.tickFlash(snap.price).padding(horizontal = 4.dp)) { RollingMoney(snap.price, MaterialTheme.typography.titleMedium, format = { Fmt.price(it) }) }
                Spacer(Modifier.height(2.dp))
                ChangePill(snap.changePct)
            }
        }
    }
}

@Composable
private fun AccountSheet(onClose: () -> Unit) {
    val app = LocalApp.current
    ModalBottomSheet(onDismissRequest = onClose, containerColor = MaterialTheme.colorScheme.surface) {
        Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 24.dp).navigationBarsPadding().verticalScroll(rememberScrollState())) {
            Text("Which account?", style = MaterialTheme.typography.headlineSmall)
            Spacer(Modifier.height(12.dp))
            for (a in app.accounts) {
                val id = a.optString("id")
                val on = id == app.account
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(if (on) MaterialTheme.colorScheme.primary.copy(alpha = 0.10f) else Color.Transparent)
                        .pressable { app.pick(id); onClose() }.padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Box(Modifier.size(12.dp).clip(CircleShape).background(if (on) MaterialTheme.colorScheme.primary else Pal.faint.copy(alpha = 0.4f)))
                    Spacer(Modifier.width(12.dp))
                    Text(a.optString("name"), style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                    when {
                        id == "paper" -> Tag("Paper", Pal.paper)
                        a.optBoolean("live") -> Tag("Live money", Pal.live)
                        else -> Tag("Test", Pal.muted)
                    }
                }
            }
            ScopeChoices(onPicked = onClose)
            if (app.accounts.any { it.optString("id").startsWith("alpaca") }) TextButton(onClick = { app.open(Screen.Accounts); onClose() }, modifier = Modifier.padding(top = 4.dp)) { Text("All accounts and groups →") }
            Spacer(Modifier.height(10.dp))
            val open = web()
            SoftButton("Connect a brokerage", Modifier.fillMaxWidth()) { open("/app#/brokers"); onClose() }
        }
    }
}

/**
 * Day trading at a glance (GET /api/daycoach?lite=1, no broker calls): the tilt level, the day plan
 * and what it holds back. Taps open the Day trading hub inside the app.
 */
@Composable
private fun DayCard() {
    val app = LocalApp.current
    val open = web()
    val d = rememberLoaded(app.version, everyMs = 60_000) { Api.obj("/daycoach?lite=1") }.data ?: return
    val level = d.optString("level", "calm")
    val (color, title) = when (level) {
        "hot" -> Pal.down to "Tilt risk is high"
        "warm" -> Color(0xFFF59E0B) to "Warming up: slow down"
        else -> Pal.up to "Calm: trade your plan"
    }
    val block = d.optString("block").takeIf { it.isNotBlank() && it != "null" }
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth().pressable(scaleTo = 0.98f, label = "Day trading hub") { open("/app#/daytrader") }) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(12.dp).clip(CircleShape).background(color))
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text("Day trading", style = MaterialTheme.typography.labelLarge, color = Pal.muted)
                Text(title, style = MaterialTheme.typography.titleMedium)
                Text(
                    listOfNotNull(
                        if (d.optBoolean("planSaved")) "Day plan set" else "No day plan yet",
                    ).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall, color = Pal.muted,
                )
            }
            Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, tint = Pal.faint)
        }
        block?.let { Banner(it, Color(0xFFF59E0B), Modifier.padding(top = 10.dp)) }
    }
}
