@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.QuestionAnswer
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import org.json.JSONObject

/**
 * The owner's 59-feature list (docs/research/feature-list-59.md), each with where it is and what is still missing.
 * "@" targets are the app's own screens; "/app#/x" opens the app's screen when it has one, else the website's page.
 * The states are the honest ones from the list: Part names the missing piece, Missing has no code yet.
 */
object Features {
    enum class State(val label: String) { Built("Built"), Part("Part built"), Missing("Not built yet") }
    data class F(val n: Int, val name: String, val state: State, val note: String, val target: String?, val native: Boolean = false) {
        /** Opens one of the app's own screens (an "@" target, or a page the app draws itself). */
        val inApp: Boolean get() = native || target?.let { it.startsWith("@") || Native.screenFor(it) != null } == true
    }

    private val B = State.Built
    private val P = State.Part
    private val M = State.Missing

    val ALL = listOf(
        F(1, "Risk preview before each order", B, "In the order review: loss at the stop, reward to risk, effective exposure.", "@trade", true),
        F(2, "One-click bracket templates", P, "Bracket orders work on Alpaca. Saved templates are not built yet.", "@trade", true),
        F(3, "Order-staging baskets", P, "Rule-based baskets exist. Queueing hand-picked orders to send together is not built yet.", "/app#/orders"),
        F(4, "Pre-market and after-hours orders", B, "Limit orders, with the session's warning.", "@trade", true),
        F(5, "Position-size calculator", B, "Trade tools → Size.", "/app#/tradetools", true),
        F(6, "Hotkeys", B, "Keyboard shortcuts on the website's active desk (a keyboard feature).", "/app#/active?web=1"),
        F(7, "Level 2 and depth", P, "What the connected data gives. Full depth needs a data license.", "@trade", true),
        F(8, "Trade journal", P, "Performance → Journal: notes, tags and mood. Screenshots are not built yet.", "/app#/insights"),
        F(9, "Options payoff with what-if", P, "Payoff chart and scenarios in the app. Price, time and volatility sliders are not built yet.", "/app#/options", true),
        F(10, "Price and indicator alerts", B, "Alerts on watchlists and signals.", "/app#/watchlists"),
        F(11, "No-code strategy builder", B, "The strategy studio on the website.", "/app#/strategies?web=1"),
        F(12, "Multi-sleeve portfolios", B, "Rotation strategies with sleeves (four at 25% each is a template).", "/app#/strategies"),
        F(13, "Signals before the close", B, "Rotation strategies and playbooks notify before the close.", "/app#/signals"),
        F(14, "Strategy marketplace with Reality Check", P, "Sharing and Reality Check exist. Selling stays behind its legal switch.", "/app#/marketplace"),
        F(15, "Walk-forward testing", P, "In Labs and on the momentum breakout page, not yet on every strategy.", "/app#/backtest"),
        F(16, "Monte Carlo", P, "Return projection in the backtest. Chance-of-ruin and drawdown odds are not built yet.", "/app#/backtest"),
        F(17, "Cost and slippage presets", P, "Cost and slippage numbers exist. Presets are not built yet.", "/app#/backtest"),
        F(18, "Drift timeline", B, "Strategy page → Reality Check → History. The app shows each strategy's Reality Check.", "/app#/strategies?web=1"),
        F(19, "Pause automation on set dates", B, "Your dates, Fed decision days and earnings days. Orders you place yourself are never blocked.", "@pause", true),
        F(20, "Intraday backtests", P, "15-minute bars for the opening-range strategy. 1- and 5-minute tests are not built yet.", "/app#/levorb", true),
        F(21, "Portfolio X-ray", B, "What you really own (funds looked through, a 3x fund counts three times), kinds, risk numbers and market-fall scenarios.", "/app#/riskview"),
        F(22, "Leveraged ETF decay", B, "Trade tools → Decay: the holding calculator.", "/app#/tradetools", true),
        F(23, "Calendar tied to positions", P, "Earnings, yes. The economic calendar is partial.", "/app#/calendar"),
        F(24, "Benchmarks", B, "Portfolio X-ray compares today's holdings with the S&P 500 and 60% stocks, 40% bonds.", "/app#/riskview"),
        F(25, "Correlation heatmap", B, "Which of your largest holdings move together, over the last year.", "/app#/riskview"),
        F(26, "Tax lots and harvesting", B, "Tax autopilot.", "/app#/taxpilot"),
        F(27, "Dividends", B, "Dividend income and the dividend calendar.", "/app#/dividends"),
        F(28, "\"Why did it buy this?\"", B, "One plain sentence for every automated trade, saved with the order.", "@why", true),
        F(29, "Weekly review", B, "This week against last, patterns in your trades, and what each automation did.", "@coach", true),
        F(30, "English to strategy draft", B, "Describe a strategy in words; you get a draft to check.", "/app#/aitools"),
        F(31, "Filing summaries", B, "Plain summaries of company filings.", "/app#/research"),
        F(32, "Behavior coaching", B, "The tilt meter and the day plan.", "/app#/daytrader", true),
        F(33, "More brokers", P, "Alpaca, Tradier, tastytrade, Schwab, TradeStation. Others need their own developer accounts.", "/app#/brokers", true),
        F(34, "Crypto exchanges", M, "Crypto trades through Alpaca. A direct exchange needs its own keys and review.", null),
        F(35, "Public API and Python SDK", P, "The API exists. The Python package is not built yet.", "/app#/developers"),
        F(36, "TradingView pack", P, "Webhooks and sample messages exist. A guided set-up is not built yet.", "/app#/developers"),
        F(37, "Scheduled exports", P, "CSV on demand. Scheduled exports are not built yet.", "/app#/insights?web=1"),
        F(38, "Learning academy", P, "Lessons and quizzes. Full courses are not built yet.", "/app#/learn"),
        F(39, "Paper-to-live checklist", B, "Day trading hub → Before real money, and the first real-money order review.", "/app#/daytrader", true),
        F(40, "Discipline leaderboard", M, "Planned to rank plan-keeping and risk control, never profit.", null),
        F(41, "Community space", P, "Social pages. A forum needs moderation first.", "/app#/traders"),
        F(42, "Goal planner", P, "The S&P 500 plan and retirement. Home and education goals are not built yet.", "/app#/sp500", true),
        F(43, "Read-only sharing", M, "Letting someone view your account without trading is not built yet.", null),
        F(44, "iPhone and Google Play apps", P, "This Android app. iPhone uses the installable web app.", null, true),
        F(45, "Push for fills, stops, signals and blocks", P, "Fills and signals. Rule blocks are not sent yet.", "@settings", true),
        F(46, "Home-screen widgets", B, "Touch and hold the home screen → Widgets → Brightolio.", null, true),
        F(47, "Themes and compact mode", B, "Settings → Theme.", "@settings", true),
        F(48, "More languages", P, "Hebrew and Spanish on the website. The app is in English for now.", null),
        F(49, "Referrals", B, "Invite a friend.", "/app#/referrals"),
        F(50, "Onboarding quiz", P, "Guided set-up. A risk-profile quiz is not built yet (it would explain, not recommend).", "/app#/start"),
        F(51, "Catalysts and earnings", P, "A warning for options you hold. A warning before the order is not built yet.", "/app#/earnings"),
        F(52, "Gap and opening range", P, "Pre-market gaps in the scanner and the leveraged breakout. A one-click opening-range bracket is not built yet.", "@scanner", true),
        F(53, "Short selling", B, "Borrow, a plan with a stop, and a squeeze score.", "/app#/short"),
        F(54, "Swing pullbacks", B, "The pullback strategy (200-day average, exits).", "/app#/strategies"),
        F(55, "Relative strength and rotation", B, "Momentum ranking, sector rotation and auto-rebalance.", "/app#/momentum"),
        F(56, "Short-dated options", P, "Time decay is shown. A warning by days left is not built yet.", "/app#/options", true),
        F(57, "Leveraged ETFs and index", P, "Entry gates and the holding calculator. A longest-hold reminder is not built yet.", "/app#/levtrio", true),
        F(58, "High-frequency style strategies", P, "Pairs and mean reversion. The explainer is still being written.", "/app#/pairs"),
        F(59, "Risk asymmetry and sizing", B, "Trade tools → Reward : risk, the loss-at-the-stop rule and locked stops.", "/app#/tradetools", true),
    )

    fun count(s: State) = ALL.count { it.state == s }
    fun inApp() = ALL.count { it.inApp }
}

private enum class FeatureFilter(val label: String) { All("All"), Built("Built"), Part("Part"), Missing("Not yet") }

@Composable
fun FeaturesScreen() {
    val app = LocalApp.current
    val open = web()
    var filter by rememberSaveable { mutableStateOf(FeatureFilter.All) }
    val shown = Features.ALL.filter {
        when (filter) {
            FeatureFilter.All -> true
            FeatureFilter.Built -> it.state == Features.State.Built
            FeatureFilter.Part -> it.state == Features.State.Part
            FeatureFilter.Missing -> it.state == Features.State.Missing
        }
    }
    LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item { BackHeader("All 59 features") { app.back() } }
        item {
            Column(Modifier.padding(horizontal = 20.dp)) {
                Text(
                    "${Features.count(Features.State.Built)} built, ${Features.count(Features.State.Part)} part built, ${Features.count(Features.State.Missing)} not built yet. " +
                        "${Features.inApp()} open as the app's own screens; the rest open the website's page inside the app.",
                    style = MaterialTheme.typography.bodyMedium, color = Pal.muted,
                )
                Spacer(Modifier.padding(top = 10.dp))
                Segmented(FeatureFilter.entries, filter, { it.label }) { filter = it }
            }
        }
        items(shown, key = { it.n }) { f ->
            FeatureRow(f) {
                when (f.target) {
                    null -> {}
                    "@trade" -> app.trade(null, "buy")
                    "@why" -> app.open(Screen.Why)
                    "@coach" -> app.open(Screen.Coach)
                    "@settings" -> app.open(Screen.Settings)
                    "@scanner" -> app.open(Screen.Scanner)
                    "@pause" -> app.open(Screen.Pause)
                    else -> open(f.target)
                }
            }
        }
        item { Spacer(Modifier.padding(bottom = 24.dp)) }
    }
}

@Composable
private fun FeatureRow(f: Features.F, onOpen: () -> Unit) {
    val color = when (f.state) { Features.State.Built -> Pal.up; Features.State.Part -> Color(0xFFF59E0B); Features.State.Missing -> Pal.muted }
    Glass(
        Modifier.padding(horizontal = 20.dp).fillMaxWidth(), padding = 14.dp, onClick = if (f.target != null) onOpen else null,
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Text("${f.n}", style = MaterialTheme.typography.titleSmall.merge(Num), color = Pal.faint, modifier = Modifier.widthIn(min = 26.dp))
            Spacer(Modifier.width(6.dp))
            Column(Modifier.weight(1f)) {
                Text(f.name, style = MaterialTheme.typography.titleSmall)
                Text(f.note, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 2.dp))
                Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Tag(f.state.label, color)
                    if (f.inApp) Tag("In the app", MaterialTheme.colorScheme.primary)
                    else if (f.target != null) Tag("Website page", Pal.muted)
                }
            }
        }
    }
}

/** "Why did it trade?" (GET /api/why): one plain sentence per automated trade. A reason that wasn't saved is shown muted, never made up. */
object Why {
    data class Trade(val symbol: String, val side: String, val qty: Double?, val price: Double?, val at: Long?, val by: String, val text: String, val saved: Boolean)

    fun parse(o: JSONObject): Pair<List<Trade>, String> = (o.optJSONArray("trades")?.objects().orEmpty().map {
        Trade(
            it.optString("symbol"), it.optString("side"), it.num("qty"), it.num("price"), Parse.time(it.opt("at")),
            it.optString("by").ifBlank { "Automation" }, it.optString("text"), it.optBoolean("saved"),
        )
    }) to o.optString("note")
}

@Composable
fun WhyScreen() {
    val app = LocalApp.current
    val d = rememberLoaded("why", app.account, app.version) { Why.parse(Api.obj("/why?account=${app.account}")) }
    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item { BackHeader("Why it traded") { app.back() } }
            val x = d.data
            when {
                x == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(5) } }
                x == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                x.first.isEmpty() -> item {
                    Empty(Icons.Outlined.QuestionAnswer, "No automated trades yet",
                        "When a strategy, bot or scheduled order trades on ${app.accountName}, the reason it traded shows here.")
                }
                else -> {
                    item { Text(x.second.ifBlank { "Written from the values each automation used when it sent the order." }, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp)) }
                    items(x.first) { t -> WhyRow(t, app.hide) }
                }
            }
            item { Spacer(Modifier.padding(bottom = 24.dp)) }
        }
    }
}

@Composable
private fun WhyRow(t: Why.Trade, hide: Boolean) {
    Glass(Modifier.padding(horizontal = 20.dp).fillMaxWidth(), padding = 14.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            TickerBadge(t.symbol)
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text("${if (t.side == "sell") "Sold" else "Bought"} ${t.symbol}", style = MaterialTheme.typography.titleSmall)
                Text("${t.by} · ${Fmt.ago(t.at)}", style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 1)
            }
            if (!hide && t.qty != null) Text("${Fmt.qty(t.qty)} @ ${Fmt.price(t.price)}", style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted)
        }
        Text(
            t.text, style = MaterialTheme.typography.bodyMedium,
            color = if (t.saved) MaterialTheme.colorScheme.onSurface else Pal.muted, modifier = Modifier.padding(top = 8.dp),
        )
    }
}

/** The weekly review (GET /api/insights/coach): this week against last, patterns in the member's own closed trades, and the automations. */
object Coach {
    data class Week(val trades: Int, val pnl: Double, val wins: Int, val losses: Int)
    data class Finding(val tone: String, val text: String, val n: Int?)
    data class Auto(val name: String, val buys: Int, val sells: Int, val closed: Int, val pnl: Double, val last: String?, val lastSaved: Boolean)
    data class Review(val thisWeek: Week, val lastWeek: Week, val findings: List<Finding>, val autos: List<Auto>, val trades: Int, val min: Int, val note: String)

    private fun week(o: JSONObject?) = Week(o?.optInt("trades") ?: 0, o?.num("pnl") ?: 0.0, o?.optInt("wins") ?: 0, o?.optInt("losses") ?: 0)

    fun parse(o: JSONObject) = Review(
        week(o.optJSONObject("thisWeek")), week(o.optJSONObject("lastWeek")),
        o.optJSONArray("findings")?.objects().orEmpty().map { Finding(it.optString("tone"), it.optString("text"), if (it.isNull("n")) null else it.optInt("n")) },
        o.optJSONArray("autos")?.objects().orEmpty().map {
            val last = it.optJSONObject("last")
            Auto(it.optString("name"), it.optInt("buys"), it.optInt("sells"), it.optInt("closed"), it.num("pnl") ?: 0.0, last?.optString("text")?.takeIf { s -> s.isNotBlank() }, last?.optBoolean("saved") ?: false)
        },
        o.optInt("trades"), o.optInt("min", 3), o.optString("note"),
    )

    fun line(w: Week, hide: Boolean) = if (w.trades == 0) "No closed trades" else
        "${w.trades} closed · ${w.wins} gained, ${w.losses} lost" + if (hide) "" else " · ${Fmt.signed(w.pnl)}"
}

@Composable
fun CoachScreen() {
    val app = LocalApp.current
    val d = rememberLoaded("coach", app.account, app.version) { Coach.parse(Api.obj("/insights/coach?account=${app.account}")) }
    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { BackHeader("Weekly review") { app.back() } }
            val r = d.data
            when {
                r == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(5) } }
                r == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                else -> {
                    item {
                        Section("This week", modifier = Modifier.padding(horizontal = 20.dp)) {
                            Text(Coach.line(r.thisWeek, app.hide), style = MaterialTheme.typography.titleSmall)
                            Text("Last week: ${Coach.line(r.lastWeek, app.hide)}", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 4.dp))
                        }
                    }
                    item {
                        Section("Patterns in your trades", if (r.trades < r.min) "Patterns show after ${r.min} closed trades on ${app.accountName}." else null, Modifier.padding(horizontal = 20.dp)) {
                            if (r.findings.isEmpty() && r.trades >= r.min) Text("Nothing stands out in your closed trades.", style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
                            for (f in r.findings) Row(Modifier.padding(vertical = 5.dp), verticalAlignment = Alignment.Top) {
                                Tag(when (f.tone) { "warn" -> "Watch"; "good" -> "Good"; else -> "Note" }, when (f.tone) { "warn" -> Color(0xFFF59E0B); "good" -> Pal.up; else -> Pal.muted })
                                Spacer(Modifier.width(8.dp))
                                Text(f.text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                            }
                        }
                    }
                    item {
                        Section("What each automation did this week", modifier = Modifier.padding(horizontal = 20.dp)) {
                            if (r.autos.isEmpty()) Text("No automated trades this week.", style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
                            for (a in r.autos) Column(Modifier.padding(vertical = 6.dp)) {
                                Text(a.name, style = MaterialTheme.typography.titleSmall)
                                Text(
                                    "${a.buys} buy${if (a.buys == 1) "" else "s"}, ${a.sells} sell${if (a.sells == 1) "" else "s"}" + if (a.closed > 0 && !app.hide) " · ${Fmt.signed(a.pnl)} on ${a.closed} closed" else "",
                                    style = MaterialTheme.typography.bodySmall, color = Pal.muted,
                                )
                                a.last?.let { Text("Last: $it", style = MaterialTheme.typography.bodySmall, color = if (a.lastSaved) MaterialTheme.colorScheme.onSurface else Pal.muted, modifier = Modifier.padding(top = 2.dp)) }
                            }
                            SoftButton("Why each trade happened", Modifier.fillMaxWidth().padding(top = 8.dp)) { app.open(Screen.Why) }
                        }
                    }
                    item { Text(r.note, style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp)) }
                }
            }
            item { Spacer(Modifier.padding(bottom = 24.dp)) }
        }
    }
}
