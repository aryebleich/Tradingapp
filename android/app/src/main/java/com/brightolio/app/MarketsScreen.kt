@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material.icons.outlined.ManageSearch
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.AutoGraph
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.Category
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.EventBusy
import androidx.compose.material.icons.outlined.PieChart
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.automirrored.outlined.EventNote
import androidx.compose.material.icons.outlined.QuestionAnswer
import androidx.compose.material.icons.outlined.Insights
import androidx.compose.material.icons.outlined.QueryStats
import androidx.compose.material.icons.outlined.Newspaper
import androidx.compose.material.icons.outlined.NorthEast
import androidx.compose.material.icons.outlined.PersonSearch
import androidx.compose.material.icons.outlined.Radar
import androidx.compose.material.icons.outlined.RocketLaunch
import androidx.compose.material.icons.outlined.Savings
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Speed
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Rule
import androidx.compose.material.icons.outlined.DirectionsWalk
import androidx.compose.material.icons.outlined.CandlestickChart
import androidx.compose.material.icons.outlined.ViewQuilt
import androidx.compose.material.icons.outlined.Timer
import androidx.compose.material.icons.outlined.Apps
import androidx.compose.material.icons.outlined.Receipt
import androidx.compose.material.icons.outlined.Payments
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.WbSunny
import androidx.compose.material.icons.outlined.Article
import androidx.compose.material.icons.outlined.SmartToy
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

private val INDEXES = listOf("SPY" to "S&P 500", "QQQ" to "Nasdaq 100", "DIA" to "Dow 30", "IWM" to "Russell 2000", "BTC/USD" to "Bitcoin", "ETH/USD" to "Ether")

private enum class MoverTab(val label: String) { Gainers("Gainers"), Losers("Losers"), Active("Most active") }

/** The Explore tools: the app's own screen when it has one, else the website's page inside the app. */
private data class Tool(val icon: ImageVector, val title: String, val path: String, val native: Screen? = null)

private val TOOLS = listOf(
    Tool(Icons.Outlined.Apps, "Everything", "", Screen.Catalog),
    Tool(Icons.Outlined.AutoAwesome, "AI assistant", "", Screen.Assistant),
    Tool(Icons.Outlined.WbSunny, "AI morning picks", "", Screen.AiPicks),
    Tool(Icons.Outlined.Article, "Weekly brief", "", Screen.Brief),
    Tool(Icons.Outlined.SmartToy, "Bots & AI agents", "", Screen.Bots),
    Tool(Icons.Outlined.ManageSearch, "Research & news", "", Screen.Research()),
    Tool(Icons.Outlined.Insights, "Stock & fund analyzer", "", Screen.Analyze()),
    Tool(Icons.Outlined.Speed, "Intraday margin room", "", Screen.MarginRoom),
    Tool(Icons.Outlined.CalendarMonth, "Calendar", "", Screen.Calendar),
    Tool(Icons.Outlined.Payments, "Dividends", "", Screen.Dividends),
    Tool(Icons.Outlined.Receipt, "Taxes", "", Screen.Tax),
    Tool(Icons.Outlined.Checklist, "All 59 features", "", Screen.Features),
    Tool(Icons.Outlined.Radar, "Scanner", "", Screen.Scanner),
    Tool(Icons.Outlined.ViewQuilt, "My panels", "", Screen.Panels),
    Tool(Icons.Outlined.Bolt, "AI signals", "", Screen.Signals),
    Tool(Icons.Outlined.NotificationsActive, "Alerts to trades", "/app#/signals"),
    Tool(Icons.Outlined.AutoGraph, "Strategies", "", Screen.Strategies),
    Tool(Icons.Outlined.QueryStats, "Performance", "", Screen.Performance),
    Tool(Icons.Outlined.Science, "Backtest", "", Screen.Backtest),
    Tool(Icons.Outlined.History, "Market replay", "", Screen.Replay),
    Tool(Icons.Outlined.CandlestickChart, "Chart types", "", Screen.ChartTypes()),
    Tool(Icons.Outlined.Link, "Two linked orders", "", Screen.LinkedOrders()),
    Tool(Icons.Outlined.DirectionsWalk, "Walk a limit order", "", Screen.WalkOrder()),
    Tool(Icons.Outlined.Rule, "Orders on a condition", "", Screen.Conditional()),
    Tool(Icons.Outlined.Speed, "How your orders filled", "", Screen.ExecQuality),
    Tool(Icons.Outlined.Category, "Sectors", "", Screen.Sectors),
    Tool(Icons.Outlined.Insights, "Options", "/app#/options"),
    Tool(Icons.Outlined.PersonSearch, "Insiders", "", Screen.Insiders),
    Tool(Icons.Outlined.Tune, "Trade tools", "/app#/tradetools"),
    Tool(Icons.Outlined.AccountBalance, "S&P 500 plan", "/app#/sp500"),
    Tool(Icons.Outlined.Savings, "Retirement", "/app#/retirement"),
    Tool(Icons.Outlined.RocketLaunch, "Leveraged ETF trio", "/app#/levtrio"),
    Tool(Icons.Outlined.NorthEast, "Leveraged breakout", "/app#/levorb"),
    Tool(Icons.Outlined.PieChart, "Portfolio X-ray", "", Screen.Xray),
    Tool(Icons.Outlined.AccountBalanceWallet, "Margin center", "", Screen.Margin),
    Tool(Icons.Outlined.Speed, "Active desk", "", Screen.Desk),
    Tool(Icons.Outlined.EventBusy, "Pause days", "", Screen.Pause),
    Tool(Icons.Outlined.NotificationsActive, "Account alerts", "", Screen.AccountWatch),
    Tool(Icons.Outlined.Timer, "Day trading hub", "", Screen.DayTrading),
    Tool(Icons.Outlined.QuestionAnswer, "Why it traded", "", Screen.Why),
    Tool(Icons.AutoMirrored.Outlined.EventNote, "Weekly review", "", Screen.Coach),
)

@Composable
fun MarketsScreen(pad: PaddingValues) {
    val app = LocalApp.current
    val open = web()
    val syms = INDEXES.map { it.first }
    val idx = rememberLoaded("idx", everyMs = 20_000, cache = "snaps:${syms.joinToString()}") { Repo.snaps(syms) }
    val idxSparks = rememberLoaded("idxs", cache = "sparks:${syms.joinToString()}") { runCatching { Repo.sparks(syms) }.getOrDefault(emptyMap()) }
    val movers = rememberLoaded("movers", everyMs = 60_000, cache = "movers") { Repo.movers() }
    val actives = rememberLoaded("actives", cache = "actives") { runCatching { Repo.actives() }.getOrDefault(emptyList()) }
    val activeSnaps = rememberLoaded(actives.data?.joinToString(), cache = "snaps:${actives.data?.joinToString()}") { actives.data?.let { Repo.snaps(it) } ?: emptyMap() }
    val news = rememberLoaded("mnews", cache = "markets-news") { runCatching { Repo.news(limit = 10) }.getOrDefault(emptyList()) }
    var tab by rememberSaveable { mutableStateOf(MoverTab.Gainers) }

    PullToRefreshBox(isRefreshing = idx.busy && idx.data != null, onRefresh = { idx.refresh(); idxSparks.refresh(); movers.refresh(); actives.refresh(); news.refresh() }, modifier = Modifier.fillMaxSize()) {
        LazyColumn(contentPadding = pad, modifier = Modifier.fillMaxSize()) {
            item { TabHeader("Markets") }
            item { SearchField { app.open(Screen.Search) } }
            item {
                LazyRow(contentPadding = PaddingValues(horizontal = 20.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(vertical = 14.dp)) {
                    items(INDEXES) { (s, name) -> IndexCard(s, name, idx.data?.get(s), idxSparks.data?.get(s)) { app.asset(s) } }
                }
            }
            item {
                Column(Modifier.padding(horizontal = 20.dp)) {
                    SectionTitle("Today's movers")
                    Spacer(Modifier.height(8.dp))
                    Segmented(MoverTab.entries, tab, { it.label }) { tab = it }
                }
            }
            item {
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 10.dp).fillMaxWidth(), padding = 8.dp) {
                    when {
                        tab == MoverTab.Active -> {
                            val list = actives.data
                            if (list == null) Box(Modifier.padding(10.dp)) { SkeletonRows(5) }
                            else if (list.isEmpty()) Empty(Icons.Outlined.Bolt, "No list right now", "Most active stocks need the market-data source.")
                            else list.take(10).forEach { s -> QuoteRow(s, activeSnaps.data?.get(s), null) { app.asset(s) } }
                        }
                        movers.data == null && movers.error == null -> Box(Modifier.padding(10.dp)) { SkeletonRows(5) }
                        movers.data == null -> Problem(movers.error ?: "", movers::refresh)
                        else -> {
                            val list = if (tab == MoverTab.Gainers) movers.data!!.first else movers.data!!.second
                            if (list.isEmpty()) Empty(Icons.Outlined.Bolt, "No movers yet", "The list fills in once the market opens.")
                            list.take(10).forEach { m -> MoverRow(m) { app.asset(m.symbol) } }
                        }
                    }
                }
            }
            item {
                Column(Modifier.padding(horizontal = 20.dp, vertical = 10.dp)) {
                    SectionTitle("Explore")
                    Spacer(Modifier.height(10.dp))
                    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), maxItemsInEachRow = 5) {
                        for (t in TOOLS) ToolTile(t, Modifier.weight(1f)) { t.native?.let { app.open(it) } ?: open(t.path) }
                    }
                }
            }
            val n = news.data.orEmpty()
            if (n.isNotEmpty()) {
                item { SectionTitle("Latest news", Modifier.padding(horizontal = 20.dp).padding(top = 10.dp), "More") { app.open(Screen.News) } }
                items(n.take(6), key = { it.id }) { NewsCard(it, Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) }
            }
            item {
                Text(
                    "Prices come from the market-data source and may be delayed. Information, not advice.",
                    style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(20.dp),
                )
            }
        }
    }
}

@Composable
fun SearchField(modifier: Modifier = Modifier.padding(horizontal = 20.dp), onClick: () -> Unit) {
    Row(
        modifier.fillMaxWidth().height(52.dp).pressable(scaleTo = 0.98f, label = "Search", onClick = onClick)
            .clip(RoundedCornerShape(18.dp)).background(Pal.card).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Outlined.Search, null, tint = Pal.muted)
        Spacer(Modifier.width(12.dp))
        Text("Search stocks, funds and crypto", color = Pal.muted, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun IndexCard(symbol: String, name: String, snap: Snap?, spark: List<Double>?, onClick: () -> Unit) {
    Glass(Modifier.width(158.dp), padding = 14.dp, onClick = onClick) {
        Text(name, style = MaterialTheme.typography.labelMedium, color = Pal.muted, maxLines = 1)
        Text(symbol, style = MaterialTheme.typography.titleMedium)
        Spacer(Modifier.height(8.dp))
        if (spark != null && spark.size > 1) Sparkline(spark, Modifier.fillMaxWidth().height(36.dp), baseline = snap?.prevClose)
        else Spacer(Modifier.height(36.dp))
        Spacer(Modifier.height(8.dp))
        if (snap == null) Skeleton(Modifier.width(90.dp).height(16.dp))
        else {
            RollingMoney(snap.price, MaterialTheme.typography.titleMedium, format = { Fmt.price(it) })
            Spacer(Modifier.height(4.dp))
            ChangePill(snap.changePct)
        }
    }
}

@Composable
private fun MoverRow(m: Mover, onClick: () -> Unit) {
    ListRow(m.symbol, m.change?.let { "${Fmt.signed(it)} today" } ?: "", Modifier.padding(horizontal = 10.dp), symbol = m.symbol, onClick = onClick) {
        Column(horizontalAlignment = Alignment.End) {
            Text(Fmt.price(m.price), style = MaterialTheme.typography.titleMedium.merge(Num))
            Spacer(Modifier.height(2.dp))
            ChangePill(m.pct)
        }
    }
}

@Composable
private fun ToolTile(t: Tool, modifier: Modifier, onClick: () -> Unit) {
    Column(modifier.pressable(label = t.title, onClick = onClick).padding(vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(52.dp).clip(RoundedCornerShape(18.dp)).background(Pal.card), contentAlignment = Alignment.Center) {
            Icon(t.icon, null, tint = MaterialTheme.colorScheme.primary)
        }
        Spacer(Modifier.height(6.dp))
        Text(t.title, style = MaterialTheme.typography.labelMedium, maxLines = 2, minLines = 2, textAlign = TextAlign.Center, overflow = TextOverflow.Ellipsis)
    }
}

/** A news story: source, time, headline and the symbols it is about. Opens the article in a browser tab. */
@Composable
fun NewsCard(n: News, modifier: Modifier = Modifier) {
    val open = web()
    val app = LocalApp.current
    Glass(modifier.fillMaxWidth(), padding = 16.dp, onClick = { if (n.url.startsWith("http")) open(n.url) }) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(n.source.ifBlank { "News" }, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
            Text("  ·  " + Fmt.ago(n.at), style = MaterialTheme.typography.labelMedium, color = Pal.muted)
        }
        Spacer(Modifier.height(6.dp))
        Text(n.headline, style = MaterialTheme.typography.titleMedium, maxLines = 3, overflow = TextOverflow.Ellipsis)
        if (n.summary.isNotBlank()) {
            Spacer(Modifier.height(4.dp))
            Text(n.summary, style = MaterialTheme.typography.bodyMedium, color = Pal.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (n.symbols.isNotEmpty()) {
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                for (s in n.symbols.take(4)) Text(
                    s, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.10f)).pressable { app.asset(s) }.padding(horizontal = 8.dp, vertical = 4.dp),
                )
            }
        }
    }
}

/** All the latest news, or one symbol's. */
@Composable
fun NewsScreen(symbol: String?) {
    val app = LocalApp.current
    val news = rememberLoaded(symbol, everyMs = 120_000) { Repo.news(symbol?.let { listOf(it) }, limit = 40) }
    PullToRefreshBox(isRefreshing = news.busy && news.data != null, onRefresh = news::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(contentPadding = PaddingValues(bottom = 24.dp), modifier = Modifier.fillMaxSize().navigationBarsPadding()) {
            item { BackHeader(if (symbol == null) "News" else "$symbol news") { app.back() } }
            when {
                news.data == null && news.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(6) } }
                news.data == null -> item { Box(Modifier.padding(20.dp)) { Problem(news.error ?: "", news::refresh) } }
                news.data!!.isEmpty() -> item { Empty(Icons.Outlined.Newspaper, "No news right now", "Check back later.") }
                else -> items(news.data!!, key = { it.id }) { NewsCard(it, Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) }
            }
        }
    }
}

/** The top of a screen opened over the tabs: back arrow, title, actions. */
@Composable
fun BackHeader(title: String, actions: @Composable () -> Unit = {}, onBack: () -> Unit) {
    Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 6.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back") }
        Text(title, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
        actions()
    }
}
