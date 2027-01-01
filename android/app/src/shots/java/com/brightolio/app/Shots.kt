package com.brightolio.app

import android.graphics.Bitmap
import androidx.compose.runtime.CompositionLocalProvider
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.runtime.remember
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread
import java.net.URLDecoder
import java.time.Instant
import kotlin.math.sin

/**
 * Screenshots of the real screens, drawn by Robolectric against a local fake of the website's API with
 * made-up example data (a paper account). Used to check the design and for the Google Play listing.
 * Run: gradle -Pshots testDebugUnitTest --tests '*Shots*'  →  android/play/screenshots/
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w360dp-h720dp-xxhdpi")
class Shots {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()
    private val out = File(System.getProperty("user.dir")).let { if (File(it, "app").exists()) it else it.parentFile }.resolve("play/screenshots").apply { mkdirs() }

    @Before fun start() = FakeApi.start()
    @After fun stop() = FakeApi.stop()

    private fun settle(ms: Long = 2500) {
        val end = System.currentTimeMillis() + ms
        while (System.currentTimeMillis() < end) { Thread.sleep(150); rule.waitForIdle() }
        rule.mainClock.advanceTimeBy(1500)
        rule.waitForIdle()
    }

    private fun shot(name: String) {
        val v = rule.activity.window.decorView
        val b = Bitmap.createBitmap(v.width, v.height, Bitmap.Config.ARGB_8888)
        v.draw(android.graphics.Canvas(b))
        File(out, "$name.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun app(dark: Boolean, setup: (AppState) -> Unit) {
        val prefs = Prefs.of(RuntimeEnvironment.getApplication()).apply { welcomed = true; guided = true; account = "paper"; hideAmounts = false }
        rule.activity.actionBar?.hide()
        rule.setContent {
            BrightolioTheme(if (dark) ThemeMode.Dark else ThemeMode.Light) {
                val app = remember { AppState(prefs, JSONObject().put("email", "you@example.com").put("plan", "pro"), {}, {}).also(setup) }
                CompositionLocalProvider(LocalApp provides app) { MainShell(app) }
            }
        }
        settle()
    }

    private fun bare(content: @androidx.compose.runtime.Composable () -> Unit) {
        rule.activity.actionBar?.hide()
        rule.setContent {
            BrightolioTheme(ThemeMode.Dark) {
                content()
            }
        }
        settle()
    }

    @Test fun ticket() {
        val prefs = Prefs.of(RuntimeEnvironment.getApplication())
        bare {
            val app = remember { AppState(prefs, JSONObject(), {}, {}) }
            CompositionLocalProvider(LocalApp provides app) {
                Backdrop {
                    androidx.compose.foundation.layout.Column(androidx.compose.ui.Modifier.statusBarsPadding().padding(top = 16.dp)) { OrderTicket("NVDA", "buy", onChange = {}, onClose = {}) }
                }
            }
        }
        shot("8-trade")
    }
    @Test fun ticketSaved() {
        val prefs = Prefs.of(RuntimeEnvironment.getApplication()).apply { account = "paper" }
        bare {
            val app = remember { AppState(prefs, JSONObject(), {}, {}) }
            CompositionLocalProvider(LocalApp provides app) {
                Backdrop {
                    androidx.compose.foundation.layout.Column(androidx.compose.ui.Modifier.statusBarsPadding().padding(top = 16.dp)) { OrderTicket("NVDA", "buy", onChange = {}, onClose = {}) }
                }
            }
        }
        rule.waitUntil(8000) { rule.onAllNodesWithText("Risk 1%").fetchSemanticsNodes().isNotEmpty() }
        rule.waitUntil(8000) { rule.onAllNodesWithText("Loading the price…").fetchSemanticsNodes().isEmpty() }
        rule.onNodeWithText("Risk 1%").performScrollTo().performClick()
        rule.waitForIdle(); shot("87-ticket-saved")
    }
    @Test fun ticketBracket() {
        val prefs = Prefs.of(RuntimeEnvironment.getApplication()).apply { account = "paper" }
        bare {
            val app = remember { AppState(prefs, JSONObject(), {}, {}) }
            CompositionLocalProvider(LocalApp provides app) {
                Backdrop {
                    androidx.compose.foundation.layout.Column(androidx.compose.ui.Modifier.statusBarsPadding().padding(top = 16.dp)) { OrderTicket("NVDA", "buy", onChange = {}, onClose = {}) }
                }
            }
        }
        rule.onNodeWithText("Add take-profit and stop-loss").performScrollTo().performClick()
        rule.waitUntil(8000) { rule.onAllNodesWithText("Swing").fetchSemanticsNodes().isNotEmpty() }
        rule.onNodeWithText("Swing").performScrollTo().performClick()
        rule.waitForIdle()
        rule.onNodeWithText("Stop-loss at").performScrollTo()
        rule.waitForIdle(); shot("38-bracket-templates")
        rule.waitUntil(8000) { rule.onAllNodesWithText("reports earnings", substring = true).fetchSemanticsNodes().isNotEmpty() }
        rule.onNodeWithText("Review order").performScrollTo()
        rule.waitForIdle(); shot("39-earnings-warning")
    }
    @Test fun riskPreview() {
        val prefs = Prefs.of(RuntimeEnvironment.getApplication())
        bare {
            val app = remember { AppState(prefs, JSONObject(), {}, {}) }
            CompositionLocalProvider(LocalApp provides app) {
                Backdrop {
                    androidx.compose.foundation.layout.Column(androidx.compose.ui.Modifier.statusBarsPadding().padding(16.dp)) {
                        RiskPreview("paper", "TQQQ", "buy", false, 60.0, null, null, null)
                    }
                }
            }
        }
        shot("23-risk-preview")
    }
    /** The home-screen widget, drawn from its layout with the texts the widget would set (sample account). */
    @Test fun widget() {
        val ctx = RuntimeEnvironment.getApplication()
        val t = WidgetData.text(true, "Alpaca", true, Account(25120.4, 4100.0, 20000.0, 24880.1, true, emptyList(), emptyList()), false, WidgetData.strategies(true, false), 0)
        val v = android.view.LayoutInflater.from(ctx).inflate(R.layout.widget_account, null)
        fun set(id: Int, s: String) { v.findViewById<android.widget.TextView>(id).text = s }
        set(R.id.w_title, t.title); set(R.id.w_value, t.value); set(R.id.w_day, t.day); set(R.id.w_strategies, t.strategies); set(R.id.w_updated, "Updated 10:42 AM")
        v.findViewById<android.widget.TextView>(R.id.w_day).setTextColor(0xFF22C55E.toInt())
        val d = ctx.resources.displayMetrics.density
        val w = (300 * d).toInt(); val h = (170 * d).toInt()
        v.measure(android.view.View.MeasureSpec.makeMeasureSpec(w, android.view.View.MeasureSpec.EXACTLY), android.view.View.MeasureSpec.makeMeasureSpec(h, android.view.View.MeasureSpec.EXACTLY))
        v.layout(0, 0, w, h)
        val pad = (24 * d).toInt()
        val b = Bitmap.createBitmap(w + pad * 2, h + pad * 2, Bitmap.Config.ARGB_8888)
        val c = android.graphics.Canvas(b); c.drawColor(0xFF2A3550.toInt()); c.translate(pad.toFloat(), pad.toFloat()); v.draw(c)
        File(out, "26-widget.png").outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
    @Test fun readyChecklist() {
        val prefs = Prefs.of(RuntimeEnvironment.getApplication())
        bare {
            val app = remember { AppState(prefs, JSONObject(), {}, {}) }
            CompositionLocalProvider(LocalApp provides app) {
                Backdrop { androidx.compose.foundation.layout.Column(androidx.compose.ui.Modifier.statusBarsPadding().padding(16.dp)) { ReadyCard() } }
            }
        }
        shot("25-before-real-money")
    }
    @Test fun decayHolding() {
        val prefs = Prefs.of(RuntimeEnvironment.getApplication())
        bare {
            val app = remember { AppState(prefs, JSONObject(), {}, {}) }
            CompositionLocalProvider(LocalApp provides app) {
                Backdrop {
                    androidx.compose.foundation.layout.Column(androidx.compose.ui.Modifier.statusBarsPadding().padding(16.dp)) {
                        HoldingResult(Decay.parse(Fake.decay()))
                    }
                }
            }
        }
        shot("24-leveraged-holding")
    }
    @Test fun welcome() { bare { Welcome {} }; shot("9-welcome") }
    @Test fun signIn() { bare { SignIn(null) {} }; shot("10-sign-in") }
    @Test fun resetPassword() { bare { ResetPasswordScreen("abcdefghijklmnopqrstuv", {}, {}) }; rule.waitForIdle(); shot("72-reset-password") }
    @Test fun confirmEmail() { bare { ConfirmEmailScreen("new.member@example.com", {}, {}) }; rule.waitForIdle(); shot("73-confirm-email") }
    @Test fun signInBeta() {
        Fake.beta = true
        try { bare { SignIn(null) {} }; rule.waitUntil(8000) { rule.onAllNodesWithText("BETA").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("61-beta-sign-in") } finally { Fake.beta = false }
    }
    @Test fun homeBeta() {
        Prefs.of(RuntimeEnvironment.getApplication()).betaClosed = null
        app(true) { it.user = JSONObject(it.user.toString()).put("beta", Fake.BETA) }; shot("62-beta-home")
    }

    @Test fun brokers() { app(true) { it.open(Screen.Brokers) }; shot("12-brokers") }
    @Test fun dayTrading() { app(true) { it.open(Screen.DayTrading) }; shot("13-day-trading") }
    @Test fun sectors() { app(true) { it.open(Screen.Sectors) }; shot("14-sectors") }
    @Test fun insiders() { app(true) { it.open(Screen.Insiders) }; shot("15-insiders") }
    @Test fun security() { app(true) { it.open(Screen.Security) }; shot("16-security") }
    @Test fun tradeTools() { app(true) { it.open(Screen.TradeTools) }; shot("17-trade-tools") }
    @Test fun options() { app(true) { it.open(Screen.Options()) }; shot("18-options") }
    @Test fun optionContract() { app(true) { it.pick("alpaca"); it.open(Screen.OptionContract("SPY270115C00600000")) }; shot("19-option-contract") }
    @Test fun sp500() { app(true) { it.open(Screen.Sp500) }; shot("20-sp500") }
    @Test fun levTrio() { app(true) { it.open(Screen.LevTrio) }; shot("21-lev-trio") }
    @Test fun levOrb() { app(true) { it.open(Screen.LevOrb) }; shot("22-lev-breakout") }
    @Test fun features() { app(true) { it.open(Screen.Features) }; shot("27-all-features") }
    @Test fun why() { app(true) { it.open(Screen.Why) }; shot("28-why-it-traded") }
    @Test fun weeklyReview() { app(true) { it.open(Screen.Coach) }; shot("29-weekly-review") }
    @Test fun strategies() { app(true) { it.open(Screen.Strategies) }; shot("30-strategies") }
    @Test fun performance() { app(true) { it.open(Screen.Performance) }; shot("31-performance") }
    @Test fun desk() { app(true) { it.open(Screen.Desk) }; shot("32-active-desk") }
    @Test fun margin() { app(true) { it.open(Screen.Margin) }; shot("33-margin-center") }
    @Test fun pause() { app(true) { it.open(Screen.Pause) }; shot("34-pause-days") }
    @Test fun xray() {
        app(true) { it.open(Screen.Xray) }; shot("35-portfolio-xray")
        rule.waitForIdle()
        rule.onAllNodes(androidx.compose.ui.test.hasScrollAction() and androidx.compose.ui.test.hasScrollToIndexAction()).onLast().performScrollToIndex(6)
        rule.waitForIdle(); shot("35b-portfolio-xray-together")
    }
    @Test fun backtest() {
        app(true) { it.open(Screen.Backtest) }
        rule.onNodeWithText("Run backtest").performScrollTo().performClick()
        val list = { rule.onAllNodes(androidx.compose.ui.test.hasScrollAction() and androidx.compose.ui.test.hasScrollToIndexAction()).onLast() }
        rule.waitUntil(15000) { list().performScrollToIndex(3); rule.onAllNodesWithText("Worst fall").fetchSemanticsNodes().isNotEmpty() }
        list().performScrollToIndex(3)
        rule.waitForIdle(); shot("36-backtest")
    }
    @Test fun signals() { app(true) { it.open(Screen.Signals) }; shot("37-ai-signals") }
    @Test fun scanner() { app(true) { it.open(Screen.Scanner) }; shot("11-scanner") }
    @Test fun home() { app(true) {}; shot("1-home-dark") }
    @Test fun homeLight() { app(false) {}; shot("1b-home-light") }
    @Test fun markets() { app(true) { it.tab = Tab.Markets }; shot("2-markets") }
    @Test fun asset() { app(true) { it.open(Screen.Asset("NVDA")) }; shot("3-asset") }
    @Config(sdk = [34], qualifiers = "w1280dp-h800dp-xhdpi")
    @Test fun tabletTwoPane() { app(true) { it.open(Screen.Asset("NVDA")) }; rule.waitForIdle(); shot("41-tablet-two-pane") }
    @Config(sdk = [34], qualifiers = "w360dp-h640dp-xhdpi")
    @Test fun terminalHome() { app(true) {}; rule.waitForIdle(); shot("42-terminal-home") }
    @Config(sdk = [34], qualifiers = "w360dp-h640dp-xhdpi")
    @Test fun terminalTicket() {
        val prefs = Prefs.of(RuntimeEnvironment.getApplication()).apply { account = "paper" }
        bare {
            val app = remember { AppState(prefs, JSONObject(), {}, {}) }
            CompositionLocalProvider(LocalApp provides app) {
                CompactScope(true) {
                    Backdrop {
                        androidx.compose.foundation.layout.Column(androidx.compose.ui.Modifier.statusBarsPadding().padding(top = 16.dp)) { OrderTicket("NVDA", "buy", onChange = {}, onClose = {}) }
                    }
                }
            }
        }
        rule.waitUntil(8000) { rule.onAllNodesWithText("Review order").fetchSemanticsNodes().isNotEmpty() }
        rule.waitForIdle(); shot("43-terminal-ticket")
    }
    @Test fun liveAsset() {
        app(true) { it.open(Screen.Asset("NVDA")) }
        rule.waitUntil(15_000) { rule.onAllNodesWithText("Live", substring = true).fetchSemanticsNodes().isNotEmpty() }
        rule.waitForIdle(); shot("40-live-price")
    }
    @Test fun activity() { app(true) { it.tab = Tab.Activity }; shot("4-activity") }
    @Test fun watchlist() { app(true) { it.open(Screen.Watchlist) }; shot("5-watchlist") }
    @Test fun account() { app(true) { it.tab = Tab.Account }; shot("6-account") }
    @Test fun settings() { app(true) { it.open(Screen.Settings) }; shot("7-settings") }
    @Test fun inbox() { app(true) { it.open(Screen.Inbox) }; rule.waitUntil(8000) { rule.onAllNodesWithText("2 unread").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("45-updates") }
    @Test fun catalog() { app(true) { it.open(Screen.Catalog) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Everything on Brightolio").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("46-everything") }
    @Test fun assistant() {
        Assistant.history.clear()
        Assistant.history.add(Assistant.Msg("user", "Buy 1 AAPL with practice money"))
        Assistant.history.add(Assistant.parse(JSONObject().put("reply", "AAPL is at $198.40. Here is the practice order; it is sent only when you press the button.")
            .put("evidence", JSONObject().put("confidenceText", "Sure: a live quote.").put("basis", JSONArray(listOf("live quote"))).put("notAdvice", "Not investment advice."))
            .put("order", JSONObject().put("symbol", "AAPL").put("side", "buy").put("qty", 1).put("type", "market").put("summary", "Buy 1 AAPL at market"))))
        app(true) { it.open(Screen.Assistant) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Place practice order").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("47-assistant")
    }
    @Test fun calendar() { app(true) { it.open(Screen.Calendar) }; rule.waitUntil(8000) { rule.onAllNodesWithText("NVDA earnings", substring = true).fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("48-calendar") }
    @Test fun dividends() { app(true) { it.open(Screen.Dividends) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Yearly income, expected").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("49-dividends") }
    @Test fun guide() { app(true) { it.open(Screen.Guide) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Welcome to Brightolio").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("53-get-started") }
    @Test fun learn() { app(true) { it.open(Screen.Learn) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Investing basics").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("54-learn") }
    @Test fun aiPicks() { app(true) { it.open(Screen.AiPicks) }; rule.waitUntil(8000) { rule.onAllNodesWithText("The AI's real record").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("55-ai-picks") }
    @Test fun brief() { app(true) { it.open(Screen.Brief) }; rule.waitUntil(8000) { rule.onAllNodesWithText("To keep an eye on").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("56-weekly-brief") }
    @Test fun bots() { app(true) { it.open(Screen.Bots) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Waiting for you").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("57-bots-agents") }
    @Test fun invite() { app(true) { it.open(Screen.Invite) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Bonus milestones").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("58-invite") }
    @Test fun homeAll() {
        try {
            app(true) { it.accounts = listOf(JSONObject().put("id", "paper").put("name", "Paper account").put("connected", true), JSONObject().put("id", "alpaca").put("name", "Alpaca paper").put("connected", true)); it.scope("all") }
            rule.waitUntil(8000) { rule.onAllNodesWithText("All accounts").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("63-home-all-accounts")
        } finally { Prefs.of(RuntimeEnvironment.getApplication()).hdrScope = "view" }
    }
    @Test fun ownerView() {
        val prefs = Prefs.of(RuntimeEnvironment.getApplication())
        bare {
            val app = remember { AppState(prefs, JSONObject().put("email", "you@example.com").put("role", "admin").put("plan", "pro"), {}, {}) }
            CompositionLocalProvider(LocalApp provides app) { androidx.compose.foundation.layout.Box(androidx.compose.ui.Modifier.fillMaxSize().background(androidx.compose.material3.MaterialTheme.colorScheme.surface).statusBarsPadding().padding(top = 16.dp)) { OwnerViewChoices {} } }
        }
        rule.waitUntil(8000) { rule.onAllNodesWithText("View as Pro").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("64-owner-view")
    }
    @Test fun accounts() { app(true) { it.open(Screen.Accounts) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Long-term").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("66-all-accounts") }
    @Test fun research() { app(true) { it.open(Screen.Research("NVDA")) }; rule.waitUntil(8000) { rule.onAllNodesWithText("News in short").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("67-research") }
    @Test fun analyze() { app(true) { it.open(Screen.Analyze("AAPL")) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Apple Inc.").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("68-analyzer") }
    @Test fun supportInbox() { app(true) { it.open(Screen.SupportInbox) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Can't link my Alpaca account").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("69-support-inbox") }
    @Test fun admins() { app(true) { it.open(Screen.Admins) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Admin phones").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("70-admins") }
    @Test fun adminMoney() { app(true) { it.open(Screen.AdminMoney) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Fees due").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("71-money-and-fees") }
    @Test fun comms() { Fake.comms = true; try { app(true) { it.open(Screen.Comms) }; rule.waitUntil(8000) { rule.onAllNodesWithText("New message").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("74-messages-and-calls") } finally { Fake.comms = false } }
    @Test fun marginRoom() { app(true) { it.open(Screen.MarginRoom) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Room left").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("75-margin-room") }
    @Test fun mfaSetup() { bare { MfaSetupScreen(JSONObject().put("hasPassword", true), {}, {}) }; rule.waitForIdle(); shot("76-two-factor-required") }
    @Test fun panels() { app(true) { it.open(Screen.Panels) }; rule.waitUntil(8000) { rule.onAllNodesWithText("NVDA").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("77-panels") }
    @Test fun replay() {
        app(true) { it.open(Screen.Replay) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Load the day").fetchSemanticsNodes().isNotEmpty() }
        rule.onNodeWithText("Load the day").performClick()
        rule.waitUntil(8000) { rule.onAllNodesWithText("Buy with half").fetchSemanticsNodes().isNotEmpty() }
        repeat(14) { rule.onNodeWithText("Next bar").performClick() }; rule.onNodeWithText("Buy with half").performScrollTo().performClick()
        repeat(16) { rule.onNodeWithText("Next bar").performClick() }; rule.onNodeWithText("Pretend account").performScrollTo(); rule.waitForIdle(); shot("78-market-replay")
    }
    @Test fun emailSwitch() { app(true) { it.open(Screen.AdminUsers) }; rule.waitUntil(8000) { rule.onAllNodesWithText("New members must confirm their email").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("80-admin-email-confirm") }
    @Test fun accountWatch() { app(true) { it.open(Screen.AccountWatch) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Save alerts").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("79-account-alerts") }
    @Test fun chartTypes() {
        app(true) { it.open(Screen.ChartTypes("NVDA")) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Baseline").fetchSemanticsNodes().isNotEmpty() }
        rule.onNodeWithText("Baseline").performScrollTo().performClick(); rule.waitForIdle(); shot("81-chart-types")
    }
    @Test fun linkedOrders() {
        app(true) { it.open(Screen.LinkedOrders("NVDA")) }; rule.waitUntil(8000) { rule.onAllNodesWithText("NVDA is at", substring = true).fetchSemanticsNodes().isNotEmpty() }
        rule.onNodeWithText("Review both orders").performScrollTo().performClick(); rule.waitForIdle(); shot("82-linked-orders")
    }
    @Test fun plans() {
        app(true) { it.open(Screen.Plans) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Open plans & billing").fetchSemanticsNodes().isNotEmpty() }
        rule.waitForIdle(); shot("83-plans")
    }
    @Test fun walkOrder() {
        app(true) { it.open(Screen.WalkOrder("NVDA")) }; rule.waitUntil(8000) { rule.onAllNodesWithText("NVDA: bid", substring = true).fetchSemanticsNodes().isNotEmpty() }
        rule.onNodeWithText("Shares").performTextInput("10"); rule.onNodeWithText("Review the order").performScrollTo().performClick(); rule.waitForIdle(); shot("84-walk-order")
    }
    @Test fun conditional() {
        app(true) { it.open(Screen.Conditional()) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Buy 10 AAPL at the market price").fetchSemanticsNodes().isNotEmpty() }
        rule.waitForIdle(); shot("85-conditional")
    }
    @Test fun execQuality() {
        app(true) { it.open(Screen.ExecQuality) }; rule.waitUntil(8000) { rule.onAllNodesWithText("By broker").fetchSemanticsNodes().isNotEmpty() }
        rule.waitForIdle(); shot("86-exec-quality")
    }
    @Test fun earn() { app(true) { it.open(Screen.Earn) }; rule.waitUntil(8000) { rule.onAllNodesWithText("How investing can earn money").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("65-how-to-earn") }
    @Test fun admin() { app(true) { it.open(Screen.Admin) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Monthly recurring").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("59-admin") }
    @Test fun adminUsers() { app(true) { it.open(Screen.AdminUsers) }; rule.waitUntil(8000) { rule.onAllNodesWithText("REAL PERSON").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("60-admin-users") }
    @Test fun appErrors() { app(true) { it.open(Screen.AppErrors) }; rule.waitUntil(8000) { rule.onAllNodesWithText("CRASH").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("52-app-errors") }
    @Test fun tax() { app(true) { it.open(Screen.Tax) }; rule.waitUntil(8000) { rule.onAllNodesWithText("Short-term gains").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("50-taxes") }
    @Test fun positions() { app(true) { it.tab = Tab.Activity }; rule.waitUntil(8000) { rule.onAllNodesWithText("Holdings").fetchSemanticsNodes().isNotEmpty() }; rule.waitForIdle(); shot("51-positions") }
    @Test fun settingsKiosk() {
        app(true) { it.open(Screen.Settings) }
        rule.onNodeWithText("Terminal kiosk").performScrollTo()
        rule.waitForIdle(); shot("44-terminal-kiosk")
    }
}

/** Made-up example data in the shapes the website's API answers with. */
object Fake {
    private val px = mapOf("SPY" to 598.42, "QQQ" to 521.10, "DIA" to 441.07, "IWM" to 229.55, "BTC/USD" to 101_250.0, "ETH/USD" to 3_912.4,
        "AAPL" to 251.33, "MSFT" to 448.70, "NVDA" to 141.92, "TSLA" to 421.06, "AMZN" to 226.65, "GOOGL" to 191.41, "META" to 610.22, "AMD" to 128.8, "PLTR" to 79.3, "COIN" to 289.9)
    fun price(s: String) = px[s] ?: 100.0
    /** The beta notice as the server sends it (src/admin/beta.js), for the shots with the switch on. */
    val BETA: JSONObject get() = JSONObject().put("label", "Beta").put("text", "Brightolio is in beta, so some things may change or not work right. Check your orders with your broker, and tell us about any problem.")
    @Volatile var comms = false
    @Volatile var beta = false
    private fun pct(s: String) = ((s.hashCode() % 500) / 100.0)

    fun answer(path: String, q: Map<String, String>): Any = when {
        path == "/combined/groups" -> JSONArray().put(JSONObject().put("id", 1).put("name", "Long-term").put("accounts", JSONArray().put("alpaca")))
        path == "/combined" -> JSONObject().put("view", "all").put("live", false)
            .put("totals", JSONObject().put("count", 2).put("equity", 148_210.55).put("dayPl", 612.40).put("dayPlPct", 0.41).put("unrealized", 9_830.12).put("cash", 21_400.0).put("buyingPower", 42_800.0)
                .put("positions", JSONArray().put(JSONObject().put("symbol", "NVDA").put("qty", 120).put("value", 41_220.0).put("weight", 27.8).put("pnl", 6_410.0).put("pnlPct", 18.4).put("accounts", JSONArray().put("alpaca").put("alpaca:2")))
                    .put(JSONObject().put("symbol", "SPY").put("qty", 80).put("value", 46_900.0).put("weight", 31.6).put("pnl", 3_120.0).put("pnlPct", 7.1).put("accounts", JSONArray().put("alpaca")))))
            .put("groups", JSONArray().put(JSONObject().put("id", 1).put("name", "Long-term").put("accounts", JSONArray().put("alpaca"))))
            .put("history", JSONObject().put("baseValue", 140_000).put("points", JSONArray().apply { for (i in 0 until 30) put(JSONObject().put("t", i).put("equity", 140_000 + i * 270 + (i % 5) * 400)) }))
            .put("accounts", JSONArray().put(JSONObject().put("id", "alpaca").put("label", "Alpaca paper").put("number", "…4821").put("counted", true).put("equity", 101_300.0).put("dayPl", 420.0).put("dayPlPct", 0.42).put("share", 68.3).put("positions", 6))
                .put(JSONObject().put("id", "alpaca:2").put("label", "Sub account 2").put("number", "…9310").put("counted", true).put("equity", 46_910.55).put("dayPl", 192.4).put("dayPlPct", 0.41).put("share", 31.7).put("positions", 3)))
        path == "/config" -> JSONObject().put("plans", JSONObject().put("free", JSONObject().put("name", "Free")).put("pro", JSONObject().put("name", "Pro")).put("elite", JSONObject().put("name", "Elite")))
        path == "/credits" -> JSONObject().put("costs", JSONObject().put("filing", 2)).put("balance", JSONObject().put("total", 140))
        path.startsWith("/plain-research/news/") -> JSONObject().put("items", JSONArray()
                .put(JSONObject().put("n", 1).put("headline", "NVIDIA unveils its next data-center chip").put("source", "Benzinga").put("url", "https://example.com/1").put("at", "2026-12-26T14:00:00Z"))
                .put(JSONObject().put("n", 2).put("headline", "Chip stocks rise as cloud spending grows").put("source", "Reuters").put("url", "https://example.com/2").put("at", "2026-12-24T10:00:00Z")))
            .put("summary", JSONObject().put("points", JSONArray().put(JSONObject().put("text", "NVIDIA showed a new data-center chip.").put("refs", JSONArray().put(1))).put(JSONObject().put("text", "Chip makers rose with cloud spending.").put("refs", JSONArray().put(2)))))
        path == "/plain-research/screen" -> JSONObject().put("year", "2025").put("sectors", JSONArray().put("Technology").put("Financials"))
            .put("criteria", JSONArray().put(JSONObject().put("id", "marketCap").put("name", "Company size (market value)").put("unit", "\$B").put("scale", 1e9).put("about", "What the whole company is worth."))
                .put(JSONObject().put("id", "pe").put("name", "Price / earnings (P/E)").put("unit", "x").put("about", "Dollars paid for \$1 of yearly profit."))
                .put(JSONObject().put("id", "netMargin").put("name", "Profit margin").put("unit", "%").put("about", "Profit from every \$100 of sales."))
                .put(JSONObject().put("id", "revenueGrowth").put("name", "Sales growth (last year)").put("unit", "%").put("about", "Sales growth.")))
            .put("rows", JSONArray().put(JSONObject().put("symbol", "NVDA").put("name", "NVIDIA").put("sector", "Technology").put("marketCap", 3.4e12).put("pe", 48.2).put("netMargin", 55.0).put("revenueGrowth", 114.0))
                .put(JSONObject().put("symbol", "JPM").put("name", "JPMorgan Chase").put("sector", "Financials").put("marketCap", 6.8e11).put("pe", 12.1).put("netMargin", 31.0).put("revenueGrowth", 9.0)))
            .put("source", JSONObject().put("name", "SEC EDGAR company filings (XBRL frames)").put("url", "https://www.sec.gov/edgar/search/"))
        path.startsWith("/invest/analyze/") -> JSONObject()
            .put("profile", JSONObject().put("name", "Apple Inc.").put("company", JSONObject().put("industry", "Consumer electronics"))
                .put("ratios", JSONObject().put("pe", 31.4).put("pb", 47.2).put("ps", 8.3).put("netMargin", 24.3).put("marketCap", 3.6e12).put("capClass", JSONObject().put("name", "Mega cap").put("about", "Over \$200 billion.")))
                .put("fundamentals", JSONObject().put("eps", 6.42).put("revenueGrowth", 4.9).put("epsGrowth", 10.2).put("netIncome", 9.7e10).put("equity", 6.2e10)))
            .put("technical", JSONObject().put("price", 236.4).put("change1y", 21.6).put("trend", "Uptrend").put("volatility", 24).put("sma50", 228.1).put("sma200", 214.9).put("rsi14", 61)
                .put("rangePos", 82).put("low52", 168.2).put("high52", 251.3).put("change1m", 3.1).put("change3m", 8.4).put("change6m", 12.0).put("macd", 1.82).put("macdSignal", 1.4)
                .put("notes", JSONArray().put("Above its 200-day average: the long trend is up.").put("RSI is 61: neither overbought nor oversold.")))
            .put("earnings", JSONObject().put("available", true).put("next", JSONObject().put("date", "2027-01-29").put("when", "after the close").put("epsEstimate", 2.35).put("revenueEstimate", 1.24e11))
                .put("score", JSONObject().put("summary", "Beat expectations in 4 of the last 4 quarters."))
                .put("history", JSONArray().put(JSONObject().put("period", "Q4 2026").put("estimate", 1.6).put("eps", 1.64).put("surprisePct", 2.5)).put(JSONObject().put("period", "Q3 2026").put("estimate", 1.43).put("eps", 1.46).put("surprisePct", 2.1))))
        path == "/account-watch" -> JSONObject().put("paid", true).put("hasLossLimit", true)
            .put("settings", JSONObject().put("on", true).put("report", true).put("dropPct", 10).put("posPct", 25).put("lossPct", 80).put("accounts", JSONArray().put("paper")))
            .put("accounts", JSONArray().put(JSONObject().put("id", "paper").put("name", "Practice account")).put(JSONObject().put("id", "alpaca:live").put("name", "Alpaca")))
        path.startsWith("/market-replay") -> JSONObject().put("symbol", "SPY").put("day", "2026-12-28").put("minutes", 5).put("prevClose", 598.4).put("bars", JSONArray().also { b ->
            var c = 599.0; for (n in 0 until 78) { val o = c; c += kotlin.math.sin(n / 6.0) * 0.9 + (if (n % 7 == 0) -0.5 else 0.25)
                b.put(JSONObject().put("t", 1798468200000L + n * 300_000L).put("o", o).put("h", maxOf(o, c) + 0.35).put("l", minOf(o, c) - 0.35).put("c", c)) } })
        path == "/scanners/panels" -> JSONObject().put("max", 12).put("maxAlerts", 3).put("panels", JSONArray().put(JSONObject().put("id", "p1").put("name", "Big movers on volume")
            .put("text", "Stocks up over 3% on twice their usual volume").put("alert", true).put("list", "The most traded US stocks today")
            .put("rule", JSONArray().put("Change today at least 3%").put("Volume against usual at least 2×")).put("sort", "Highest first by: Change today")
            .put("how", JSONArray()).put("spec", JSONObject())))
        path == "/scanners/panels/p1/list" -> JSONObject().put("result", JSONObject().put("cols", JSONArray().put("price").put("change").put("relVol"))
            .put("matches", 2).put("looked", 60).put("noData", 0).put("at", 1766932200000L).put("source", "alpaca")
            .put("rows", JSONArray().put(JSONObject().put("symbol", "NVDA").put("at", JSONObject().put("price", 141.2).put("change", 4.31).put("relVol", 2.4)))
                .put(JSONObject().put("symbol", "PLTR").put("at", JSONObject().put("price", 78.05).put("change", 3.12).put("relVol", 2.1)))))
        path.startsWith("/invest/margin/room") -> JSONObject().put("account", "paper").put("live", false).put("estimated", true)
            .put("now", JSONObject().put("equity", 24800).put("required", 9120).put("room", 15680).put("usedPct", 37).put("loan", 6200).put("borrowed", true).put("fallPct", 41.2).put("level", "watch"))
            .put("low", JSONObject().put("room", 14210).put("at", 1766932200000L))
            .put("rules", JSONArray().put(JSONArray().put("What it is").put("Your room is your equity minus what your broker requires you to keep for the positions you hold. Below zero, you have an intraday margin deficit.")))
        path == "/comms/status" -> JSONObject().put("enabled", Fake.comms).put("configured", true).put("number", "+18455550142")
        path == "/comms/calls" -> JSONObject().put("calls", JSONArray().put(JSONObject().put("id", 1).put("direction", "in").put("peerLast4", "2231").put("status", "missed").put("startedAt", 1766900000000L).put("seen", 0)))
        path == "/admin/site/money" -> JSONObject().put("stats", JSONObject().put("depositFees", 412.5).put("commissions", 0).put("referredSignups", 38).put("referredPaying", 9))
            .put("leaders", JSONArray().put(JSONObject().put("email", "ana@example.com").put("invited", 12).put("paying", 4)))
        path == "/admin/site/admins" -> JSONObject().put("builtIn", JSONArray().put("ow•••@example.com")).put("fromEnv", JSONArray()).put("added", JSONArray().put("helper@example.com"))
            .put("phones", JSONObject().put("builtIn", JSONArray().put("+1•••••••1234")).put("added", JSONArray()))
        path == "/public/features" -> JSONObject().put("beta", if (beta) BETA else JSONObject.NULL)
        path == "/auth/me" -> JSONObject().put("user", JSONObject().put("email", "you@example.com").put("plan", "pro"))
        path == "/accounts" -> JSONArray().put(JSONObject().put("id", "paper").put("name", "Paper account").put("connected", true))
            .put(JSONObject().put("id", "alpaca").put("name", "Alpaca").put("connected", true).put("live", true))
            .put(JSONObject().put("id", "tradier").put("name", "Tradier").put("connected", true).put("live", false))
        path == "/account" -> account()
        path == "/alpaca/data/snapshots" -> JSONObject().also { o -> q["symbols"].orEmpty().split(",").filter { it.isNotBlank() }.forEach { s -> o.put(s, snap(s)) } }
        path == "/alpaca/data/bars" -> JSONObject().also { o -> q["symbols"].orEmpty().split(",").filter { it.isNotBlank() }.forEach { s -> o.put(s, bars(s, q["timeframe"] ?: "1Day")) } }
        path == "/alpaca/data/movers" -> JSONObject()
            .put("gainers", JSONArray(listOf("PLTR" to 8.4, "COIN" to 6.1, "AMD" to 4.8, "TSLA" to 3.9, "NVDA" to 3.2).map { (s, p) -> JSONObject().put("symbol", s).put("price", price(s)).put("change", price(s) * p / 100).put("percent_change", p) }))
            .put("losers", JSONArray(listOf("META" to -2.9, "GOOGL" to -1.7, "AMZN" to -1.1).map { (s, p) -> JSONObject().put("symbol", s).put("price", price(s)).put("change", price(s) * p / 100).put("percent_change", p) }))
        path == "/alpaca/data/most-actives" -> JSONObject().put("most_actives", JSONArray(listOf("NVDA", "TSLA", "AAPL", "PLTR", "AMD").map { JSONObject().put("symbol", it) }))
        path == "/alpaca/data/news" -> news()
        path == "/prefs/orders" -> JSONObject().put("value", JSONObject("""{"oneTap":false,"mute":[],"presets":[{"name":"Small buy","side":"buy","type":"market","notional":500},{"name":"Risk 1%","side":"buy","type":"limit","riskPct":1,"stopPct":5,"targetPct":10,"tif":"day"}]}"""))
        path.startsWith("/exec/quality") -> JSONObject("""{"month":"2026-12","months":["2026-12","2026-11"],"practice":true,"partial":false,
            "total":{"orders":14,"measured":13,"cost":-3.42,"bps":-1.85,"better":8,"worse":5,"ackMs":180,"fillMs":420},
            "byBroker":[{"name":"Practice account","orders":14,"measured":13,"cost":-3.42,"bps":-1.85,"better":8,"worse":5,"ackMs":180,"fillMs":420}],
            "byType":[{"name":"Market","orders":9,"measured":9,"cost":1.2,"bps":0.9,"better":3,"worse":6,"ackMs":150,"fillMs":300},{"name":"Limit","orders":5,"measured":4,"cost":-4.62,"bps":-4.1,"better":4,"worse":0,"ackMs":200,"fillMs":95000}],
            "byHour":[{"name":"First half hour","orders":4,"measured":4,"cost":2.1,"bps":3.2,"better":1,"worse":3,"ackMs":210,"fillMs":500},{"name":"Midday to 3:30","orders":10,"measured":9,"cost":-5.52,"bps":-3.1,"better":7,"worse":2,"ackMs":170,"fillMs":400}],
            "orders":[{"at":1798468200000,"symbol":"AAPL","side":"buy","venue":"Practice account","type":"Market","price":215.12,"expected":215.10,"from":"the ask","cents":2,"bps":0.93,"ackMs":150,"fillMs":310},
              {"at":1798381800000,"symbol":"NVDA","side":"sell","venue":"Practice account","type":"Limit","price":150.40,"expected":150.00,"from":"its limit","cents":-40,"bps":-26.67,"ackMs":190,"fillMs":88000}]}""")
        path == "/paper/conditional" -> JSONObject().put("max", 10).put("orders", JSONArray()
            .put(JSONObject().put("id", 1).put("orderText", "Buy 10 AAPL at the market price").put("conds", JSONArray().put("AAPL is above \$215.00").put("it is 10:00 a.m. or later, New York time")).put("status", "waiting").put("checkedAt", 1798468200000L).put("expiresAt", 1801060200000L))
            .put(JSONObject().put("id", 2).put("orderText", "Sell 5 NVDA at \$150.00 or better").put("conds", JSONArray().put("RSI (14 days) of NVDA is above 70")).put("status", "placed").put("note", "Placed on 12/22").put("checkedAt", 1798468200000L)))
        path.startsWith("/orders/chart") -> JSONObject().put("position", JSONObject().put("qty", 40).put("avgPrice", 141.2))
            .put("orders", JSONArray().put(JSONObject().put("side", "sell").put("qty", 40).put("type", "limit").put("limitPrice", 142.3)))
        path.startsWith("/desk/quote/") -> path.removePrefix("/desk/quote/").let { s ->
            JSONObject().put("symbol", s).put("price", price(s)).put("bid", price(s) - 0.02).put("ask", price(s) + 0.02).put("source", "Example data")
                .put("freshness", JSONObject().put("label", "Real-time")).put("session", JSONObject().put("open", true).put("label", "Market open · closes 4:00 PM ET"))
                .put("holding", JSONObject().put("qty", if (s == "NVDA") 40 else 0).put("available", if (s == "NVDA") 40 else 0).put("avgPrice", 118.5))
        }
        path.startsWith("/asset-profile/") -> JSONObject().put("profile", JSONObject().put("ticker", "NVDA").put("name", "NVIDIA Corporation").put("assetType", "Equity")
            .put("sector", "AI, Cloud & Semiconductors").put("headquarters", "Santa Clara, California")
            .put("overview", "NVIDIA designs graphics processors and the systems built around them. Its data center chips and software are the most widely used hardware for training and running AI models; gaming, professional graphics and car computers make up the rest.")
            .put("keyProductsOrHoldings", JSONArray(listOf("Data center GPUs", "CUDA software platform", "Networking", "Gaming GPUs", "Automotive AI"))))
        path == "/orders" -> JSONArray()
            .put(JSONObject().put("id", "po12").put("orderId", 12).put("symbol", "AAPL").put("side", "buy").put("qty", 5).put("price", 245).put("status", "open").put("source", "limit @ 245 · GTC").put("at", now() - 3_600_000))
            .put(JSONObject().put("id", 31).put("symbol", "NVDA").put("side", "buy").put("qty", 40).put("price", 118.5).put("status", "filled").put("source", "market").put("at", now() - 86_400_000L * 9))
            .put(JSONObject().put("id", 30).put("symbol", "SPY").put("side", "buy").put("qty", 60).put("price", 561.2).put("status", "filled").put("source", "market").put("at", now() - 86_400_000L * 30))
            .put(JSONObject().put("id", 29).put("symbol", "TSLA").put("side", "sell").put("qty", 10).put("price", 402.1).put("status", "filled").put("source", "market").put("at", now() - 86_400_000L * 41))
        path == "/alerts" -> JSONArray()
            .put(JSONObject().put("id", 1).put("symbol", "NVDA").put("op", "above").put("price", 150).put("kind", "price").put("active", 1))
            .put(JSONObject().put("id", 2).put("symbol", "SPY").put("op", "below").put("price", 2).put("kind", "pct_close").put("active", 1))
        path == "/daycoach" && q["lite"] == null -> fullCoach()
        path == "/alpaca/status" -> JSONObject().put("active", JSONObject().put("type", "keys").put("live", true)).put("oauth", JSONObject().put("enabled", true))
        path == "/brokerages" -> JSONArray()
            .put(JSONObject().put("id", "schwab").put("name", "Charles Schwab").put("about", "Stocks, ETFs and options at Schwab. Sign in with your Schwab login.").put("kind", "oauth").put("available", true).put("connected", false))
            .put(JSONObject().put("id", "tradier").put("name", "Tradier").put("about", "Low-cost stock and options trading with an API access token.").put("kind", "token").put("connected", true).put("live", false).put("account", "4821"))
        path.startsWith("/brokerages/") && path.endsWith("/summary") -> JSONObject().put("equity", 12840.5).put("cash", 2310.0).put("positions", JSONArray().put(1).put(2).put(3))
        path == "/market/categories" -> JSONObject().put("live", true).put("note", "Prices from the market-data source.").put("categories", JSONArray()
            .put(JSONObject().put("name", "Technology").put("about", "Software, chips and the hardware that runs them.").put("etf", "XLK").put("etfChangePct", 1.18)
                .put("companies", JSONArray(listOf("AAPL" to "Apple", "MSFT" to "Microsoft", "NVDA" to "NVIDIA", "AVGO" to "Broadcom", "ORCL" to "Oracle", "AMD" to "AMD").map { (sym, n) -> JSONObject().put("symbol", sym).put("name", n).put("price", price(sym)).put("changePct", pct(sym)) })))
            .put(JSONObject().put("name", "Health care").put("about", "Drug makers, insurers and devices.").put("companies", JSONArray()))
            .put(JSONObject().put("name", "Financials").put("about", "Banks and payments.").put("companies", JSONArray())))
        path == "/insiders" -> JSONObject().put("note", "From SEC EDGAR Form 4 filings.").put("rows", JSONArray(listOf(
            listOf("NVDA", "Mark Stevens", "Director", 12000.0, 118.4), listOf("PLTR", "Alexander Moore", "Director", 40000.0, 24.1), listOf("JPM", "James Dimon", "Chief Executive Officer", 9000.0, 241.8), listOf("CRM", "Laura Alber", "Director", 2500.0, 302.2),
        ).mapIndexed { i, r -> JSONObject().put("symbol", r[0]).put("insider", r[1]).put("role", r[2]).put("code", "P").put("codeName", "Buy").put("plan10b51", i == 2).put("shares", r[3]).put("price", r[4]).put("value", (r[3] as Double) * (r[4] as Double)).put("date", "2026-12-1${i}").put("filed", "2026-12-1${i + 2}").put("lag", 2).put("url", "https://www.sec.gov/") }))
        path == "/auth/sessions" -> JSONArray()
            .put(JSONObject().put("id", "a1").put("current", true).put("ip", "203.0.113.7").put("ua", "Mozilla/5.0 (Linux; Android 15) BrightolioApp/3.4.1").put("createdAt", now() - 3_600_000L))
            .put(JSONObject().put("id", "b2").put("current", false).put("ip", "198.51.100.4").put("ua", "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)").put("createdAt", now() - 86_400_000L * 3))
        path == "/daycoach" -> JSONObject().put("level", "warm").put("score", 3).put("signs", 1).put("planSaved", true)
        path == "/active" -> JSONObject().put("session", JSONObject().put("state", "open").put("label", "Market open").put("minutesToClose", 134)).put("killed", false)
            .put("money", JSONObject().put("equity", 115447.8).put("cash", 22310.0).put("buyingPower", 44620.0).put("today", 339.87).put("todayPct", 0.3))
            .put("movers", JSONObject().put("gainers", JSONArray(listOf("SMCI" to 12.4, "PLTR" to 8.1, "COIN" to 6.3).map { (k, v) -> JSONObject().put("symbol", k).put("pct", v) }))
                .put("losers", JSONArray(listOf("NKE" to -7.2, "INTC" to -4.4, "BA" to -3.1).map { (k, v) -> JSONObject().put("symbol", k).put("pct", v) })))
            .put("engines", JSONArray().put(JSONObject().put("id", "intraday").put("name", "AI intraday").put("on", true).put("account", "paper").put("href", "bots/intraday"))
                .put(JSONObject().put("id", "newspicks").put("name", "AI morning picks").put("on", false).put("account", "paper").put("href", "signals/newspicks")))
            .put("note", "Prices may be delayed depending on your data plan. Day trading is risky and often loses money.")
            .put("positions", JSONArray().put(JSONObject().put("symbol", "NVDA").put("qty", 40).put("value", 5240.0).put("pnl", 815.2).put("pnlPct", 18.4)).put(JSONObject().put("symbol", "SPY").put("pnlPct", 6.2)).put(JSONObject().put("symbol", "AAPL").put("pnlPct", -2.7)))
        path.startsWith("/portfolio-risk") -> JSONObject().put("equity", 115447.8).put("loan", 0).put("shorts", JSONArray())
            .put("holdings", JSONArray(listOf("SPY", "NVDA", "TQQQ", "AAPL", "TLT").map { JSONObject().put("symbol", it) }))
            .put("byKind", JSONArray(listOf("Funds" to 50.2, "Stocks" to 22.1, "Leveraged funds" to 8.4, "Cash" to 19.3).map { (k, v) -> JSONObject().put("name", k).put("pct", v) }))
            .put("concentration", JSONObject().put("warnings", JSONArray().put("8.4% is in leveraged funds. They move 2-3 times the market each day and can lose most of their value in a bad stretch, even if the market later recovers.")))
            .put("risk", JSONObject().put("beta", 1.18).put("volatilityYearPct", 19.6).put("badDayPct", -1.9).put("worstDayPct", -4.7))
            .put("exposure", JSONObject().put("net", 112480.0).put("netPct", 97.4)
                .put("funds", JSONArray().put(JSONObject().put("symbol", "TQQQ").put("times", 3).put("tracks", "Nasdaq-100").put("value", 9700.0).put("acts", 29100.0)))
                .put("groups", JSONArray(listOf(Triple("S&P 500", "SPY", 50.2), Triple("Nasdaq-100", "TQQQ", 25.2), Triple("NVDA", "NVDA", 11.6), Triple("AAPL", "AAPL", 6.1), Triple("TLT", "TLT", 4.3)).map { (n, sy, p) -> JSONObject().put("name", n).put("symbols", JSONArray().put(sy)).put("pct", p) })))
            .put("correlations", JSONObject().put("symbols", JSONArray(listOf("SPY", "TQQQ", "NVDA", "AAPL", "TLT")))
                .put("matrix", JSONArray(listOf(listOf(null, 0.93, 0.71, 0.78, -0.21), listOf(0.93, null, 0.79, 0.74, -0.18), listOf(0.71, 0.79, null, 0.52, -0.12), listOf(0.78, 0.74, 0.52, null, -0.15), listOf(-0.21, -0.18, -0.12, -0.15, null)).map { r -> JSONArray(r.map { it ?: JSONObject.NULL }) }))
                .put("average", 0.39).put("closest", JSONObject().put("a", "SPY").put("b", "TQQQ").put("corr", 0.93)).put("loosest", JSONObject().put("a", "SPY").put("b", "TLT").put("corr", -0.21)).put("skipped", JSONArray()))
            .put("benchmarks", JSONObject().put("days", 252).put("rows", JSONArray(listOf(Triple("Today's holdings", 21.4, -14.2), Triple("S&P 500 (SPY)", 16.8, -9.9), Triple("60% stocks, 40% bonds", 10.3, -6.4)).map { (n, r, d) -> JSONObject().put("name", n).put("returnPct", r).put("maxDrawdownPct", d).put("volatilityPct", if (n.startsWith("Today")) 19.6 else if (n.startsWith("S&P")) 15.1 else 9.8) })))
            .put("scenarios", JSONArray(listOf(Triple("Market falls 10%", -13600.0, -11.8), Triple("Market falls 20%", -27200.0, -23.6), Triple("2008 financial crisis (S&P 500 -55%)", -74800.0, -64.8)).map { (n, l, p) -> JSONObject().put("name", n).put("loss", l).put("pct", p) }))
        path == "/backtest" -> JSONObject().put("symbol", "SPY").put("holding", true)
            .put("m", JSONObject().put("ret", 148.2).put("bh", 196.4).put("cagr", 9.5).put("dd", 19.8).put("sharpe", 0.82).put("trades", 14).put("win", 57.1).put("exposure", 71.3))
            .put("curve", JSONArray((0 until 120).map { i -> JSONObject().put("d", "2016-%02d-01".format(1 + i % 12)).put("eq", 10000 * (1 + i * 0.0124 + 0.06 * sin(i / 6.0))).put("bh", 10000 * (1 + i * 0.0164 + 0.05 * sin(i / 5.0))) }))
            .put("trades", JSONArray(listOf(Triple("2024-11-06", "2025-04-04", -6.2), Triple("2025-05-12", "2025-12-02", 14.9), Triple("2026-01-15", "2026-03-10", 3.1)).map { (a, b, p) -> JSONObject().put("entryDate", a).put("exitDate", b).put("pnlPct", p).put("reason", if (p < 0) "exit rule" else "exit rule") }))
            .put("projection", JSONObject().put("p5", -14.8).put("median", 9.1).put("p95", 31.6).put("probLoss", 24.5))
            .put("walkForward", JSONObject().put("beatRate", 50).put("folds", JSONArray(listOf(Triple("2017-03-01", "2019-01-30", 12.4 to 18.1), Triple("2019-02-01", "2021-01-29", 31.0 to 29.2), Triple("2021-02-01", "2023-01-30", -3.1 to 2.4), Triple("2023-02-01", "2025-01-30", 41.2 to 38.8)).map { (a, b, r) -> JSONObject().put("from", a).put("to", b).put("ret", r.first).put("bh", r.second) })))
        path == "/aisignals" -> JSONObject().put("day", "2026-12-23").put("total", 6).put("shown", 6)
            .put("signals", JSONArray(listOf(
                listOf("NVDA", "Pullback in a strong trend", 64.2, 3.1, 212, 128.4, 121.9, 141.4, 10),
                listOf("COST", "Short-term oversold in an uptrend", 71.5, 1.8, 96, 912.0, 884.6, 952.0, 5),
                listOf("XOM", "20-day breakout", 58.0, 2.4, 141, 118.2, 112.8, 128.9, 10)).map { r ->
                JSONObject().put("symbol", r[0]).put("setupName", r[1]).put("win_rate", r[2]).put("avg_return", r[3]).put("samples", r[4]).put("entry", r[5]).put("stop", r[6]).put("target", r[7]).put("horizon", r[8]) }))
            .put("auto", JSONObject().put("enabled", true).put("account", "paper").put("perTradeUsd", 1000).put("maxOpen", 5).put("minWinRate", 55))
            .put("limits", JSONObject().put("signalAuto", "paper"))
            .put("trades", JSONArray().put(JSONObject().put("symbol", "AMD").put("status", "target").put("qty", 7).put("entry", 141.2).put("exit_price", 152.9).put("account", "paper"))
                .put(JSONObject().put("symbol", "PLTR").put("status", "open").put("qty", 12).put("entry", 79.4).put("account", "paper")))
        path.endsWith("/card") && path.startsWith("/stock/") -> JSONObject().put("symbol", "NVDA").put("nextEarnings", JSONObject().put("date", java.time.LocalDate.now(java.time.ZoneId.of("America/New_York")).plusDays(2).toString()).put("estimated", false))
        path == "/inbox/count" -> JSONObject().put("unread", 2)
        path == "/inbox" -> JSONObject().put("unread", 2).put("more", false).put("messages", JSONArray(listOf(
            JSONObject().put("id", 9).put("kind", "alerts").put("title", "NVDA rose above $142").put("body", "NVDA is at $142.49, above the $142.00 alert you set.").put("link", "/app#/chart?symbol=NVDA").put("at", java.time.Instant.now().minusSeconds(600).toString()).put("read", false),
            JSONObject().put("id", 8).put("kind", "orders").put("title", "Order filled: bought 10 AAPL").put("body", "Filled at $198.40 on the practice account.").put("link", "/app#/orders").put("at", java.time.Instant.now().minusSeconds(5400).toString()).put("read", false),
            JSONObject().put("id", 7).put("kind", "strategies").put("title", "Your S&P 500 plan rebalanced").put("body", "3 orders were placed on the practice account. Open the plan to see them.").put("link", "/app#/strategies").put("at", java.time.Instant.now().minusSeconds(86400 * 2).toString()).put("read", true),
        )))
        path.startsWith("/events/month") -> {
            val ym = java.time.YearMonth.now(); fun day(n: Int) = ym.atDay(n.coerceAtMost(ym.lengthOfMonth())).toString()
            JSONObject().put("ym", ym.toString()).put("enabled", true).put("held", JSONArray(listOf("AAPL", "NVDA")))
                .put("earnings", JSONArray(listOf(
                    JSONObject().put("date", day(java.time.LocalDate.now().dayOfMonth)).put("symbol", "NVDA").put("when", "after close").put("epsEstimate", 0.81),
                    JSONObject().put("date", day(java.time.LocalDate.now().dayOfMonth)).put("symbol", "MSFT").put("when", "after close").put("epsEstimate", 3.12),
                    JSONObject().put("date", day(8)).put("symbol", "AAPL").put("when", "after close").put("epsEstimate", 2.35),
                    JSONObject().put("date", day(15)).put("symbol", "JPM").put("when", "before open"),
                )))
                .put("ipos", JSONArray(listOf(JSONObject().put("date", day(11)).put("symbol", "NOVA").put("name", "Nova Robotics").put("exchange", "NASDAQ").put("price", "18-20"))))
                .put("actions", JSONArray(listOf(JSONObject().put("date", day(5)).put("symbol", "KO").put("type", "Dividend").put("detail", "$0.51/sh"))))
                .put("tradingDays", JSONArray((1..ym.lengthOfMonth()).map { ym.atDay(it) }.filter { it.dayOfWeek.value <= 5 && it.dayOfMonth != 25 }.map { JSONObject().put("date", it.toString()).put("open", "09:30").put("close", if (it.dayOfMonth == 24) "13:00" else "16:00") }))
        }
        path.startsWith("/income") -> JSONObject().put("total", 1284.60).put("yieldOnValue", 1.11).put("drip", true).put("reminders", true).put("source", "Alpaca")
            .put("rows", JSONArray(listOf(
                JSONObject().put("symbol", "KO").put("qty", 120).put("dps", 2.04).put("yieldPct", 3.1).put("income", 244.8).put("nextEx", "2027-03-13").put("safety", JSONObject().put("score", 82).put("label", "Safe")),
                JSONObject().put("symbol", "JNJ").put("qty", 40).put("dps", 5.2).put("yieldPct", 3.3).put("income", 208.0).put("nextEx", "2027-02-20").put("safety", JSONObject().put("score", 77).put("label", "Safe")),
                JSONObject().put("symbol", "SCHD").put("qty", 200).put("dps", 2.66).put("yieldPct", 3.6).put("income", 532.0).put("nextEx", JSONObject.NULL),
                JSONObject().put("symbol", "AAPL").put("qty", 30).put("dps", 1.04).put("yieldPct", 0.5).put("income", 31.2).put("safety", JSONObject().put("score", 64).put("label", "Fair")),
                JSONObject().put("symbol", "NVDA").put("qty", 12).put("dps", 0.04).put("yieldPct", 0.03).put("income", 0.48),
            )))
            .put("monthly", JSONArray(listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec").mapIndexed { i, m ->
                JSONObject().put("month", "$m 2027").put("income", listOf(61.2, 52.0, 194.2, 61.2, 52.0, 194.2, 61.2, 52.0, 194.2, 61.2, 52.0, 194.2)[i]).put("items", JSONArray(listOf(JSONObject().put("symbol", if (i % 3 == 2) "SCHD" else "KO"))))
            }))
            .put("calendar", JSONArray(listOf(JSONObject().put("ex_date", "2027-01-08").put("payable_date", "2027-01-22").put("symbol", "KO").put("rate", 0.51).put("amount", 61.2))))
        path.startsWith("/tax/books") -> JSONObject().put("quarters", JSONArray(listOf(1, 2, 3, 4).map { q -> JSONObject().put("q", q).put("due", listOf("2026-04-15", "2026-06-15", "2026-09-15", "2027-01-15")[q - 1]).put("estimatedTax", listOf(410.0, 655.5, 820.0, 1022.4)[q - 1]) }))
        path == "/newspicks" -> JSONObject().put("day", "2026-12-24").put("dataEnabled", true).put("placedToday", false)
            .put("settings", JSONObject().put("enabled", true).put("mode", "approve").put("account", "paper").put("live", false).put("budget", 500).put("perStock", 200).put("maxPicks", 3))
            .put("record", JSONObject().put("days", 42).put("picks", 118).put("hitRate", 54).put("losses", 54).put("avg", 0.31).put("worst", -2.84).put("best", 3.12))
            .put("evidence", JSONObject().put("confidenceText", "How sure: medium. Built on news headlines, prices before the open.").put("notAdvice", "Information, not advice. Past results do not promise future returns."))
            .put("picks", JSONArray()
                .put(JSONObject().put("rank", 1).put("symbol", "NVDA").put("score", 0.82).put("reasons", JSONArray().put("Pre-market up 2.1% on strong data-center orders.").put("Three positive headlines in the last 12 hours.")).put("sources", JSONArray().put(JSONObject().put("title", "Chip orders climb into year end").put("url", "https://example.com/a"))))
                .put(JSONObject().put("rank", 2).put("symbol", "AMZN").put("score", 0.64).put("reasons", JSONArray().put("Holiday sales estimates raised.")).put("sources", JSONArray())))
            .put("history", JSONArray().put(JSONObject().put("day", "2026-12-23").put("symbol", "MSFT").put("rank", 1).put("ret", 1.24)).put(JSONObject().put("day", "2026-12-23").put("symbol", "TSLA").put("rank", 2).put("ret", -1.8)))
        path == "/brief" -> JSONObject().put("thisWeek", "2026-12-21").put("email", false)
            .put("latest", JSONObject().put("week", "2026-12-21").put("byAi", true).put("headline", "A quiet week: your net worth rose 1.2%, mostly from your S&P 500 fund")
                .put("paragraphs", JSONArray().put("Your accounts ended the week at \$124,880, up \$1,480 since the last brief. Most of it came from SPY, which rose 1.9%.").put("You added \$500 to the practice account on Tuesday; no money left any account."))
                .put("watch", JSONArray().put("NVDA reports earnings on January 8.").put("Cash is 21% of your accounts, more than usual for you."))
                .put("data", JSONObject().put("netWorth", 124880).put("netWorthChange", 1480).put("moneyIn", 500).put("moneyOut", 0)))
            .put("past", JSONArray().put(JSONObject().put("week", "2026-12-14").put("headline", "Tech pulled your accounts down 0.8%")))
        path == "/mybrief" -> JSONObject().put("empty", false).put("lines", JSONArray().put("Biggest moves today: NVDA +2.1%, AAPL -0.6%."))
            .put("rows", JSONArray().put(JSONObject().put("symbol", "SPY").put("held", true).put("weightPct", 42.4).put("price", 600.81).put("changePct", 0.4).put("sector", "Index fund")))
            .put("earnings", JSONArray()).put("headlines", JSONArray()).put("note", "")
        path == "/admin/email-confirm" -> JSONObject().put("on", false).put("working", false).put("waiting", 0).put("title", "Confirm email at sign-up").put("name", "New members must confirm their email")
            .put("about", "After signing up with an email and password, the member enters a 6-digit code we email. Until then they can't trade, deposit or link a broker.")
        path == "/admin/summary" -> JSONObject().put("funnel", JSONObject().put("mrr", 1240).put("arr", 14880).put("revenue30", 1310).put("conversion", 4.2)
                .put("signups", 312).put("connected", 88).put("traded", 141).put("trialing", 9).put("paying", 13))
            .put("pendingTransfers", JSONArray().put(JSONObject().put("id", 21).put("email", "lee@example.com").put("amount", 500).put("at", 1766880000000L)))
            .put("feesDue", JSONArray().put(JSONObject().put("id", 20).put("email", "kim@example.com").put("amount", 18.4).put("memo", "Performance fee, November")))
            .put("mrr", 1240).put("byKind", JSONArray().put(JSONObject().put("kind", "performance_fee").put("status", "due").put("total", 18.4)).put(JSONObject().put("kind", "performance_fee").put("status", "collected").put("total", 96)))
            .put("payments", JSONArray().put(JSONObject().put("name", "Bank transfer").put("via", "Stripe ACH").put("cost", "0.8%, at most \$5").put("on500", 4).put("enabled", true))
                .put(JSONObject().put("name", "Debit card").put("via", "Helcim").put("cost", "about 0.5% + 25¢").put("on500", 2.75).put("enabled", false)))
            .put("depositFee", JSONObject().put("percent", 1).put("fixed", 0).put("collected", 412.5))
            .put("users", JSONArray()
                .put(JSONObject().put("id", 4).put("email", "dana@example.com").put("nickname", "QuietOtter").put("plan", "pro").put("role", "user").put("totp_enabled", 1).put("phone_verified", 1).put("google", 1).put("created_at", 1766620800000))
                .put(JSONObject().put("id", 3).put("email", "test+3@example.com").put("nickname", "SwiftHeron").put("plan", "free").put("role", "user").put("totp_enabled", 0).put("phone_verified", 0).put("google", 0).put("created_at", 1766534400000))
                .put(JSONObject().put("id", 2).put("email", "zx81kq@mail.example").put("nickname", "BoldLynx").put("plan", "free").put("role", "user").put("totp_enabled", 0).put("phone_verified", 0).put("google", 0).put("created_at", 1766448000000))
                .put(JSONObject().put("id", 1).put("email", "you@example.com").put("nickname", "Owner").put("plan", "ultimate").put("role", "admin").put("totp_enabled", 1).put("phone_verified", 1).put("google", 1).put("created_at", 1764547200000)))
        path == "/admin/messages" -> JSONArray().put(JSONObject().put("id", 1).put("status", "open").put("name", "Sam Lee").put("email", "sam@example.com").put("subject", "Can't link my Alpaca account").put("body", "I pasted my paper keys but the page says they are wrong. Did I copy the wrong ones?").put("at", 1766900000000L)).put(JSONObject().put("id", 2).put("status", "closed"))
        path == "/admin/users/check" -> JSONObject().put("about", "A best guess at who opened each account. These are hints, not proof.")
            .put("stats", JSONArray().put(JSONArray().put("Real people").put(2)).put(JSONArray().put("Testers").put(1)).put(JSONArray().put("Bots").put(1)).put(JSONArray().put("Not sure").put(0)))
            .put("filters", JSONArray().put(JSONArray().put("").put("All")).put(JSONArray().put("real").put("Real person")).put(JSONArray().put("unsure").put("Not sure")).put(JSONArray().put("test").put("Tester")).put(JSONArray().put("bot").put("Bot")))
            .put("rows", JSONArray()
                .put(JSONObject().put("id", 4).put("label", "real").put("labelText", "Real person").put("made", "Android app").put("how", "Google").put("why", JSONArray().put("Signed in on 6 days")))
                .put(JSONObject().put("id", 3).put("label", "test").put("labelText", "Tester").put("made", "Website").put("how", "Email and password").put("why", JSONArray().put("A test address")))
                .put(JSONObject().put("id", 2).put("label", "bot").put("labelText", "Bot").put("made", "Website").put("how", "Email and password").put("why", JSONArray().put("Never signed in again")))
                .put(JSONObject().put("id", 1).put("label", "real").put("labelText", "Real person").put("made", "Website").put("how", "Google").put("why", JSONArray())))
            .put("safetyTitle", "Admin and Google accounts").put("safetyOk", "Nothing to look at").put("safety", JSONArray())
        path == "/referrals" -> JSONObject().put("code", "a1b2c3d4").put("link", "https://app.brightolio.com/?ref=a1b2c3d4").put("invited", 4).put("paying", 2).put("credit", 20).put("reward", 10).put("friendDays", 30)
            .put("milestones", JSONArray().put(JSONObject().put("at", 3).put("bonus", 25)).put(JSONObject().put("at", 10).put("bonus", 100)).put(JSONObject().put("at", 25).put("bonus", 300)))
            .put("next", JSONObject().put("at", 3).put("bonus", 25))
        path == "/agent" -> JSONObject().put("boundaries", JSONObject().put("paused", false)).put("effective", JSONObject().put("paper", "approve"))
            .put("orders", JSONArray()
                .put(JSONObject().put("id", 7).put("agent", "Claude").put("account", "paper").put("symbol", "MSFT").put("side", "buy").put("notional", 250).put("type", "market").put("est_usd", 250).put("reason", "Pulled back 4% to its 50-day average while earnings estimates rose.").put("status", "pending").put("created_at", 0))
                .put(JSONObject().put("id", 6).put("agent", "ChatGPT").put("account", "paper").put("symbol", "TSLA").put("side", "sell").put("qty", 2).put("type", "limit").put("limit_price", 455.0).put("reason", "").put("status", "rejected").put("created_at", 0)))
        path == "/aibots" -> JSONObject().put("bots", JSONArray()
            .put(JSONObject().put("id", 3).put("name", "Weekly S&P 500").put("kind", "dca").put("account", "paper").put("symbol", "SPY").put("active", 1).put("every_min", 10080).put("last_run", System.currentTimeMillis() - 3600_000).put("last_result", "Bought \$50 of SPY")))
        path == "/learn" -> JSONObject().put("lessons", JSONArray()
            .put(JSONObject().put("id", "basics").put("title", "Investing basics").put("minutes", 3).put("done", true).put("body", JSONArray().put("A diversified portfolio spreads risk.")).put("quiz", JSONArray().put(JSONObject().put("q", "What does diversification do?").put("a", JSONArray().put("Guarantees a profit").put("Spreads risk")))))
            .put(JSONObject().put("id", "options").put("title", "Options: the risks").put("minutes", 4).put("done", false).put("body", JSONArray()).put("quiz", JSONArray()))
            .put(JSONObject().put("id", "crypto").put("title", "Crypto: the risks").put("minutes", 3).put("done", false).put("body", JSONArray()).put("quiz", JSONArray())))
        path == "/admin/client-errors" -> JSONObject().put("errors", JSONArray()
            .put(JSONObject().put("source", "android").put("message", "IllegalStateException: chart has no points").put("count", 14).put("users", 9).put("at", System.currentTimeMillis() - 7 * 60_000).put("where", "Asset").put("version", "4.16.512").put("device", "Android 16 · Google Pixel 9").put("fatal", true).put("stack", "at ChartKt.draw (Chart.kt:88)"))
            .put(JSONObject().put("source", "web").put("message", "TypeError: x is undefined").put("count", 3).put("users", 2).put("at", System.currentTimeMillis() - 3 * 3600_000).put("where", "#/positions").put("device", "Chrome mobile")))
        path == "/tax" -> JSONObject().put("shortTerm", 2140.5).put("longTerm", 3820.0).put("washSaleDisallowed", 86.2).put("net", 5960.5).put("estimatedTax", 1022.4).put("carryforward", 0)
            .put("bracket", 0.24).put("ltRate", 0.15).put("stateRate", 0.05)
            .put("harvest", JSONArray(listOf(JSONObject().put("symbol", "TSLA").put("unrealized", -640.0).put("note", "Selling would offset gains; wait 31 days before buying it back."))))
            .put("rows", JSONArray(listOf(
                JSONObject().put("symbol", "NVDA").put("qty", 10).put("acquired", "2025-03-04T15:00:00Z").put("sold", "2026-11-18T15:00:00Z").put("proceeds", 1420.0).put("cost", 980.0).put("gain", 440.0).put("longTerm", true),
                JSONObject().put("symbol", "AMD").put("qty", 25).put("acquired", "2026-06-02T15:00:00Z").put("sold", "2026-10-09T15:00:00Z").put("proceeds", 3600.0).put("cost", 3200.0).put("gain", 400.0).put("longTerm", false),
                JSONObject().put("symbol", "PLTR").put("qty", 40).put("acquired", "2026-08-12T15:00:00Z").put("sold", "2026-09-01T15:00:00Z").put("proceeds", 1100.0).put("cost", 1186.2).put("gain", -86.2).put("longTerm", false).put("washSale", true),
            )))
        path == "/brackets" -> JSONObject().put("examples", false).put("templates", JSONArray().put(JSONObject().put("name", "Swing").put("stopPct", 4).put("targetPct", 10).put("riskPct", 1)).put(JSONObject().put("name", "Tight").put("stopPct", 1.5).put("targetPct", 3).put("riskPct", 0.5)))
        path == "/invest/margin" -> JSONObject().put("equity", 115447.8).put("cash", -18200.0).put("long", 133647.8).put("short", 0).put("loan", 18200.0)
            .put("maintenance", 40094.3).put("cushion", 75353.5).put("cushionPct", 65.3)
            .put("qualifies", JSONObject().put("margin", true).put("shorting", true).put("note", "Practice account: margin rules are simulated, shorting has no minimum."))
            .put("positions", JSONArray().put(JSONObject().put("symbol", "NVDA").put("qty", 40).put("value", 5240.0).put("callPrice", 18.2)).put(JSONObject().put("symbol", "SPY").put("qty", 100).put("value", 58000.0).put("callPrice", 129.4)))
            .put("rules", JSONObject().put("explain", JSONArray().put(JSONArray(listOf("Initial margin (Reg T)", "You can borrow up to 50% of a stock purchase."))).put(JSONArray(listOf("Maintenance margin", "Your equity must stay at least 25% of the stocks held.")))))
        path == "/risk/pause" -> JSONObject().put("settings", JSONObject().put("fomc", true).put("earnings", "stock")
                .put("dates", JSONArray().put(JSONObject().put("from", "2027-01-15").put("to", "2027-01-19").put("note", "Vacation"))))
            .put("today", JSONObject.NULL).put("earningsReady", true).put("max", 30)
            .put("next", JSONArray().put(JSONObject().put("from", "2027-01-15").put("to", "2027-01-19").put("why", "Vacation")).put(JSONObject().put("from", "2027-01-27").put("to", "2027-01-27").put("why", "Federal Reserve decision day")))
        path == "/library/pending" -> JSONArray().put(JSONObject().put("id", 2).put("name", "Sector rotation").put("account", "paper")
            .put("orders", JSONArray().put(JSONObject().put("side", "buy").put("qty", 14).put("ticker", "XLK").put("price", 241.2)).put(JSONObject().put("side", "sell").put("qty", 20).put("ticker", "XLE").put("price", 88.6))))
        path == "/library" -> JSONObject().put("limits", JSONObject().put("saved", 25).put("auto", 10)).put("strategies", JSONArray()
            .put(JSONObject().put("id", 1).put("name", "Momentum top 3").put("ready", true).put("account", "paper").put("allocation", 40).put("mode", "auto").put("lastRun", "2026-12-21")
                .put("lastResult", JSONObject().put("summary", "BUY 6 NVDA, SELL 10 XOM")).put("reality", JSONObject().put("status", "healthy").put("days", 34).put("winRate", 56).put("cumReturn", 4.8)))
            .put(JSONObject().put("id", 2).put("name", "Sector rotation").put("ready", true).put("account", "paper").put("allocation", 30).put("mode", "approve")
                .put("reality", JSONObject().put("status", "watch").put("days", 21).put("winRate", 48).put("cumReturn", -1.2)))
            .put(JSONObject().put("id", 3).put("name", "Dividend core").put("ready", false).put("account", "paper").put("allocation", 30).put("mode", "manual")
                .put("reality", JSONObject().put("status", "learning").put("days", 0))))
        path == "/insights" -> JSONObject().put("twr", JSONObject().put("total", 9.4).put("annualized", 14.1).put("series", JSONArray((0 until 60).map { i -> JSONObject().put("twr", i * 0.16 + kotlin.math.sin(i / 4.0) * 1.2) })))
            .put("stats", JSONObject().put("trades", 42).put("winRate", 57.1).put("avgWin", 184.2).put("avgLoss", -121.5).put("profitFactor", 1.98).put("avgHoldDays", 3.4)
                .put("byWeekday", JSONArray(listOf("Monday" to 220.0, "Tuesday" to -80.0, "Wednesday" to 410.0, "Thursday" to 130.0, "Friday" to -160.0).map { (k, v) -> JSONObject().put("key", k).put("trades", 8).put("pnl", v) })))
            .put("bySymbol", JSONArray(listOf("NVDA" to 820.0, "SPY" to 410.0, "MSFT" to 150.0, "TSLA" to -240.0).map { (k, v) -> JSONObject().put("symbol", k).put("total", v) }))
        path == "/insights/journal" -> JSONObject().put("moods", JSONArray(listOf("calm", "confident", "unsure", "fomo"))).put("trips", JSONArray()
            .put(JSONObject().put("symbol", "NVDA").put("pnl", 312.4).put("pnlPct", 4.1).put("holdDays", 2.5).put("closedAt", System.currentTimeMillis() - 86_400_000).put("exitFill", 11).put("whyIn", "Momentum top 3 said to raise NVDA to its 33% share.").put("note", "Waited for the pullback instead of chasing.").put("tags", "pullback").put("mood", "calm"))
            .put(JSONObject().put("symbol", "TSLA").put("pnl", -140.0).put("pnlPct", -2.3).put("holdDays", 0.2).put("closedAt", System.currentTimeMillis() - 3 * 86_400_000L).put("exitFill", 12)))
        path == "/why" -> JSONObject().put("note", "Written from the values each automation used when it sent the order. It explains the rule, not whether the trade was a good idea.").put("trades", JSONArray()
            .put(JSONObject().put("symbol", "TQQQ").put("side", "buy").put("qty", 12).put("price", 84.2).put("at", System.currentTimeMillis() - 3_600_000).put("by", "Leveraged ETF trio").put("saved", true)
                .put("text", "\"Leveraged ETF trio\" said to raise TQQQ to its 34% share. QQQ closed above its 200-day average (yes)."))
            .put(JSONObject().put("symbol", "AAPL").put("side", "sell").put("qty", 5).put("price", 251.3).put("at", System.currentTimeMillis() - 86_400_000).put("by", "Rule bot").put("saved", true)
                .put("text", "RSI(14) was 72.4, above 70."))
            .put(JSONObject().put("symbol", "MSFT").put("side", "buy").put("qty", 2).put("price", 478.0).put("at", System.currentTimeMillis() - 9 * 86_400_000L).put("by", "Scheduled order").put("saved", false)
                .put("text", "Sent by an automation. The values behind it were not saved with this trade.")))
        path == "/insights/coach" -> JSONObject().put("trades", 14).put("min", 3)
            .put("thisWeek", JSONObject().put("trades", 5).put("pnl", 212.4).put("wins", 3).put("losses", 2))
            .put("lastWeek", JSONObject().put("trades", 7).put("pnl", -84.1).put("wins", 3).put("losses", 4))
            .put("findings", JSONArray()
                .put(JSONObject().put("tone", "warn").put("n", 4).put("text", "After a loss, your next trade was 1.8 times bigger on average (4 times)."))
                .put(JSONObject().put("tone", "good").put("n", 6).put("text", "Your best setup so far is \"Opening range\": $310 over 6 trades, 67% gained.")))
            .put("autos", JSONArray()
                .put(JSONObject().put("name", "Leveraged ETF trio").put("buys", 2).put("sells", 1).put("closed", 1).put("pnl", 64.0).put("last", JSONObject().put("text", "QQQ closed above its 200-day average.").put("saved", true)))
                .put(JSONObject().put("name", "Scheduled order").put("buys", 1).put("sells", 0).put("closed", 0).put("pnl", 0).put("last", JSONObject().put("text", "Sent by an automation. The values behind it were not saved with this trade.").put("saved", false))))
            .put("note", "From your own closed trades only, before costs and taxes. A pattern over a few trades can be chance. This is a look back at your habits, not advice on what to trade.")
        path == "/daycoach/ready" -> JSONObject().put("done", 3).put("total", 6).put("note", "A checklist of habits, not a promise: most day traders lose money, prepared or not. You decide when to use real money, and practice stays free.")
            .put("items", JSONArray(listOf(
                listOf("trades", true, "20 finished practice trades", "20 of 20 on the paper account", "#/dashboard"), listOf("plan", false, "30 days of keeping your plan", "12 of 30 days reviewed with the plan kept", "#/daytrader"),
                listOf("loss", true, "A daily loss limit", "New buys stop for the day when you reach it", "#/risk"), listOf("size", true, "A size limit", "The largest order, position or loss per trade", "#/risk"),
                listOf("lesson", false, "The basics lesson", "A few minutes, with a short quiz", "#/learn"), listOf("mfa", false, "Two-factor sign-in or a passkey", "Protects the account that holds your money", "#/security"),
            ).map { JSONObject().put("key", it[0]).put("ok", it[1]).put("name", it[2]).put("note", it[3]).put("href", it[4]) }))
        path == "/risk/preview" -> JSONObject().put("symbol", "TQQQ").put("kind", "long").put("leverage", 3)
            .put("typicalDay", JSONObject().put("usd", 186.4).put("pct", 1.86)).put("roughDay", JSONObject().put("usd", 372.8).put("pct", 3.73))
            .put("worst", JSONObject().put("usd", 5004.0).put("pct", 50.04))
            .put("cash", JSONObject().put("before", 10000).put("after", 4996).put("borrowed", 0)).put("weight", JSONObject().put("before", 0).put("after", 50.04))
            .put("exposure", JSONObject().put("before", 22.0).put("after", 172.1)).put("rules", JSONObject().put("notes", JSONArray()))
            .put("warnings", JSONArray()
                .put(JSONObject().put("key", "weight").put("text", "TQQQ would be 50% of this account. One bad day in it moves everything."))
                .put(JSONObject().put("key", "exposure").put("text", "Counting leveraged funds at their multiple, the account would behave like 172% invested.")))
        path == "/tools/decay" && q["symbol"] == null -> JSONObject().put("mine", JSONArray().put(JSONObject().put("symbol", "SOXL").put("since", "2026-11-02").put("days", 49)))
            .put("funds", JSONArray(listOf("TQQQ" to "Nasdaq-100", "UPRO" to "S&P 500", "SOXL" to "ICE Semiconductor Index", "TNA" to "Russell 2000").map { JSONObject().put("symbol", it.first).put("name", "ProShares/Direxion 3x ${it.second}").put("leverage", 3).put("underlying", it.second) }))
        path == "/tools/decay" -> decay()
        path.startsWith("/optdesk/chain/") -> chain()
        path.startsWith("/optdesk/contract/") -> contract(q["side"] != "sell")
        path == "/sp500" -> sp500()
        path == "/sp500/projection" -> JSONObject().put("contributed", 73000).put("p10", 118000).put("p50", 176000).put("p90", 262000).put("lossChance", 3)
            .put("bands", JSONArray((0..20).map { y -> JSONObject().put("year", y).put("p10", 1000 + 3300.0 * y * (1 + y / 60.0)).put("p50", 1000 + 3600.0 * y * (1 + y / 20.0)).put("p90", 1000 + 3600.0 * y * (1 + y / 9.0)) }))
        path == "/levtrio" -> levTrio()
        path == "/levorb" -> levOrb()
        path == "/levorb/live" -> JSONObject().put("on", false).put("gate", true).put("account", "paper").put("pick", "alpaca").put("riskPct", 1).put("scalePct", 25).put("capUsd", 0).put("cost", 2)
            .put("scales", JSONArray(listOf(10, 25, 50, 100))).put("accounts", JSONArray().put(JSONObject().put("id", "alpaca").put("name", "Alpaca").put("live", true)))
            .put("acct", JSONObject().put("equity", 25120.4).put("cash", 25120.4))
        path == "/scanners/run" -> JSONArray(listOf(
            Triple("NVDA", 72.4, 12.1), Triple("PLTR", 66.0, 18.4), Triple("AVGO", 61.2, 7.9), Triple("META", 55.1, 5.6), Triple("AAPL", 48.3, 2.2), Triple("MSFT", 44.0, -1.4), Triple("TSLA", 38.9, -6.3), Triple("INTC", 27.5, -9.8),
        ).map { (sym, rsi, roc) ->
            JSONObject().put("symbol", sym).put("match", true).put("price", price(sym)).put("rsi14", rsi).put("roc1m", roc).put("fromHighPct", if (roc > 5) -1.5 else -12.0)
                .put("aboveSma200", roc > 0).put("goldenCross", roc > 5).put("patterns", JSONArray(if (sym == "AVGO") listOf("bull_engulfing") else emptyList<String>()))
        })
        else -> JSONObject()
    }

    private fun now() = System.currentTimeMillis()

    fun decay(): JSONObject = JSONObject().put("symbol", "TQQQ").put("leverage", 3).put("plain", "QQQ").put("from", "2026-06-22").put("to", "2026-12-21").put("days", 126)
        .put("fund", 18.4).put("index", 9.1).put("simple", 27.3).put("gap", -8.9).put("path", -7.6).put("rest", -1.3).put("worstDrop", -31.2).put("volUsed", 21.5)
        .put("holds", JSONArray(listOf(1 to "1 day", 5 to "1 week", 21 to "1 month", 63 to "3 months", 126 to "6 months", 252 to "1 year").map { (d, n) -> JSONObject().put("days", d).put("name", n).put("flat", -(1 - Math.exp(-3 * 0.215 * 0.215 * d / 252)) * 100) }))
        .put("points", JSONArray((0..60).map { i -> val ix = 9.1 * i / 60 + 5 * Math.sin(i / 6.0); JSONObject().put("d", "x").put("simple", 3 * ix).put("fund", 3 * ix - 8.9 * i / 60) }))
        .put("source", "Example data").put("riskNote", "Leveraged ETFs reset every day; held longer, they can lose money even when the index rises.")

    private fun chain(): JSONObject {
        val spot = 598.42
        val cs = JSONArray()
        for (k in 580..616 step 3) for (call in listOf(true, false)) {
            val itm = if (call) k < spot else k > spot
            val intr = maxOf(0.0, if (call) spot - k else k - spot)
            val mid = intr + 6.5 * Math.exp(-Math.abs(spot - k) / 18.0)
            val d = (if (call) 1 else -1) * (0.5 + (spot - k) / 60.0 * (if (call) 1 else 1)).coerceIn(0.03, 0.97).let { if (call) it else 1 - it }
            cs.put(JSONObject().put("symbol", "SPY270115${if (call) "C" else "P"}00${k}000").put("type", if (call) "call" else "put").put("strike", k)
                .put("bid", mid - 0.05).put("ask", mid + 0.05).put("mid", mid).put("iv", 14.2 + Math.abs(spot - k) / 8).put("delta", d)
                .put("moneyness", if (Math.abs(spot - k) < 1.5) "ATM" else if (itm) "ITM" else "OTM"))
        }
        return JSONObject().put("underlying", "SPY").put("spot", spot).put("expiration", "2027-01-15").put("dte", 25)
            .put("expirations", JSONArray(listOf("2026-12-24" to 3, "2026-12-31" to 10, "2027-01-15" to 25, "2027-02-19" to 60, "2027-03-19" to 88).map { JSONObject().put("date", it.first).put("dte", it.second) }))
            .put("expectedMove", JSONObject().put("pct", 2.4).put("oneSd", 14.3)).put("contracts", cs)
    }

    private fun contract(buy: Boolean): JSONObject {
        val prem = 9.8
        val sc = JSONArray((-10..10 step 2).map { m ->
            val px = 598.42 * (1 + m / 100.0)
            val exp = (maxOf(0.0, px - 600) - prem) * 100 * (if (buy) 1 else -1)
            JSONObject().put("move", m).put("price", px).put("cells", JSONArray(listOf(exp * 0.55 + (if (buy) -120 else 120), exp * 0.8, exp).map { JSONObject().put("pnl", it) }))
        })
        return JSONObject().put("spot", 598.42)
            .put("contract", JSONObject().put("symbol", "SPY270115C00600000").put("type", "call").put("strike", 600).put("expiration", "2027-01-15").put("dte", 25)
                .put("bid", 9.75).put("ask", 9.85).put("mid", prem).put("iv", 15.1).put("delta", 0.48).put("theta", -0.21).put("probItm", 46).put("moneyness", "OTM"))
            .put("analysis", JSONObject().put("cost", prem * 100 * (if (buy) 1 else -1)).put("maxLoss", if (buy) prem * 100 else "unlimited").put("maxGain", if (buy) "unlimited" else prem * 100)
                .put("breakeven", 609.8).put("probProfit", if (buy) 36 else 64).put("thetaPerDay", -21).put("scenarios", sc))
    }

    private fun sp500() = JSONObject().put("price", 6012.4).put("day", 0.62).put("ytd", 24.1).put("y1", 26.3).put("cagr5", 14.4).put("cagr10", 12.8).put("cagrAll", 10.2).put("maxDrawdown", -56.8).put("since", "1957-03-04")
        .put("source", "Example data").put("chart", JSONArray((0..120).map { 4200 + it * 15.0 + 120 * Math.sin(it / 7.0) }))
        .put("years", JSONArray(listOf(2015 to 1.4, 2016 to 12.0, 2017 to 21.8, 2018 to -4.4, 2019 to 31.5, 2020 to 18.4, 2021 to 28.7, 2022 to -18.1, 2023 to 26.3, 2024 to 25.0, 2025 to 17.9, 2026 to 24.1).map { JSONObject().put("year", it.first).put("ret", it.second) }))
        .put("funds", JSONArray().put(JSONObject().put("symbol", "VOO").put("fee", 0.03)).put(JSONObject().put("symbol", "SPY").put("fee", 0.09)).put(JSONObject().put("symbol", "IVV").put("fee", 0.03)))
        .put("plans", JSONArray().put(JSONObject().put("id", 7).put("symbol", "VOO").put("account", "paper").put("notional", 250).put("repeat", "monthly").put("next_run", "2027-01-01T14:35:00Z")))

    private fun levTrio() = JSONObject().put("account", "paper").put("gate", true).put("paperDays", 6).put("paperNeeded", 10)
        .put("risk", "Leveraged ETFs move two or three times the index each day and can lose a large part of their value in hours.")
        .put("config", JSONObject().put("enabled", true).put("trailPct", 7))
        .put("rules", JSONObject().put("buyAt", "9:35").put("picks", 3).put("trailPct", 7).put("lastBuy", "2:30 PM").put("sellAt", "15:30"))
        .put("accounts", JSONArray().put(JSONObject().put("id", "alpaca").put("name", "Alpaca").put("live", true)))
        .put("today", JSONObject().put("phase", "bought").put("account", "paper").put("banned", JSONArray().put("LABU"))
            .put("positions", JSONArray()
                .put(JSONObject().put("symbol", "TQQQ").put("lev", 3).put("qty", 52).put("entry", 82.1).put("last", 84.6).put("stop", 81.2).put("status", "open").put("pnl", 130.0))
                .put(JSONObject().put("symbol", "SOXL").put("lev", 3).put("qty", 140).put("entry", 30.4).put("last", 31.1).put("stop", 29.6).put("status", "open").put("pnl", 98.0))
                .put(JSONObject().put("symbol", "LABU").put("lev", 3).put("qty", 40).put("entry", 110.2).put("exit", 102.4).put("status", "stopped").put("pnl", -312.0)))
            .put("log", JSONArray().put(JSONObject().put("at", now() - 3_600_000).put("msg", "LABU hit its 7% trailing stop; bought SOXL instead."))))
        .put("past", JSONArray().put(JSONObject().put("day", "2026-12-18").put("account", "paper").put("pnl", 214.5).put("picks", JSONArray(listOf("TQQQ", "UPRO", "TNA").map { JSONObject().put("symbol", it).put("status", "closed") }))))

    private fun levOrb() = JSONObject().put("riskNote", "3x ETFs can move 10% or more in a day; a stop can fill far below its price.").put("note", "Rules, not predictions. Before fees and taxes.")
        .put("config", JSONObject().put("enabled", true).put("mode", "paper").put("account", "paper"))
        .put("stats", JSONObject().put("trades", 38).put("winRate", 47).put("expectancyR", 0.31).put("pnl", 1842.6))
        .put("today", JSONObject().put("tradingDay", true).put("state", JSONObject().put("phase", "in").put("pos", JSONObject().put("qty", 60).put("symbol", "TQQQ").put("entry", 83.4).put("stop", 81.9))
            .put("or", JSONObject().put("l", 81.7).put("h", 83.2)).put("log", JSONArray().put(JSONObject().put("m", "9:45").put("msg", "Breakout above 83.20 on 2.1× volume; bought 60 TQQQ.")))))
        .put("journal", JSONArray()
            .put(JSONObject().put("day", "2026-12-18").put("etf", "SOXL").put("exit_reason", "Target 2R reached").put("r", 2.0))
            .put(JSONObject().put("day", "2026-12-17").put("etf", "TNA").put("exit_reason", "Stopped out").put("r", -1.0))
            .put(JSONObject().put("day", "2026-12-16").put("why", "No gap large enough today")))

    private fun fullCoach() = JSONObject()
        .put("tilt", JSONObject().put("level", "warm").put("score", 42).put("advice", "Two quick buys after a loss. Take five minutes before the next trade.")
            .put("signs", JSONArray().put(JSONObject().put("text", "A buy within 3 minutes of a losing sale")))
            .put("today", JSONObject().put("trades", 4).put("closed", 3).put("wins", 2).put("losses", 1).put("pnl", 182.4)))
        .put("plan", JSONObject().put("maxTrades", 6).put("maxLosers", 3).put("stopAt", "15:30").put("setups", "Opening range breakout").put("rule", "Every trade has a stop").put("hold", true))
        .put("planSaved", true).put("limits", JSONObject())
        .put("badges", JSONObject().put("streak", 3).put("earned", 2).put("list", JSONArray()
            .put(JSONObject().put("icon", "📝").put("name", "Planner").put("earned", true))
            .put(JSONObject().put("icon", "🧘").put("name", "Cool head").put("earned", true))
            .put(JSONObject().put("icon", "📚").put("name", "Reviewer").put("earned", false).put("how", "Review 5 days"))))

    private fun snap(s: String): JSONObject {
        val p = price(s); val prev = p / (1 + pct(s) / 100)
        return JSONObject().put("latestTrade", JSONObject().put("p", p)).put("dailyBar", JSONObject().put("o", prev * 1.002).put("h", p * 1.01).put("l", prev * 0.99).put("c", p).put("v", 48_200_000))
            .put("prevDailyBar", JSONObject().put("c", prev))
    }

    private fun bars(s: String, tf: String): JSONArray {
        val n = when (tf) { "5Min" -> 78; "15Min" -> 26; "30Min" -> 70; "1Hour" -> 150; "1Week" -> 260; else -> 250 }
        val step = when (tf) { "5Min" -> 300_000L; "15Min" -> 900_000L; "30Min" -> 1_800_000L; "1Hour" -> 3_600_000L; "1Week" -> 604_800_000L; else -> 86_400_000L }
        val end = Instant.now().toEpochMilli()
        val p = price(s); val start = p / (1 + pct(s) / 100 * (if (step < 86_400_000L) 1.0 else 4.0))
        val seed = s.hashCode()
        return JSONArray((0 until n).map { i ->
            val f = i / (n - 1.0)
            val wig = Math.abs(p - start) * 0.25 + p * 0.0006
            val c = start + (p - start) * f + wig * sin(i * 0.13 + seed) + wig * 0.3 * sin(i * 0.47 + seed * 0.5)
            val cc = if (i == n - 1) p else c
            val o = cc * (1 + 0.006 * sin(i * 1.7 + seed))
            JSONObject().put("t", Instant.ofEpochMilli(end - (n - 1 - i) * step).toString()).put("o", o).put("h", maxOf(o, cc) * (1 + 0.004 * (1 + sin(i * 0.9)))).put("l", minOf(o, cc) * (1 - 0.004 * (1 + sin(i * 1.3))))
                .put("c", cc).put("v", 30_000_000 + 12_000_000 * sin(i * 0.61 + seed) + 6_000_000 * sin(i * 2.1))
        })
    }

    private fun account(): JSONObject {
        val days = 120
        val hist = JSONArray((0 until days).map { i ->
            val day = java.time.LocalDate.now().minusDays((days - 1 - i).toLong())
            JSONObject().put("day", day.toString()).put("equity", 100_000 + i * 115.0 + 1400 * sin(i / 6.0) + 600 * sin(i / 2.3))
        })
        val last = hist.getJSONObject(days - 1).getDouble("equity")
        val prev = hist.getJSONObject(days - 2).getDouble("equity")
        return JSONObject().put("equity", last).put("lastEquity", prev).put("cash", 18_430.55).put("startCash", 100_000).put("history", hist)
            .put("positions", JSONArray()
                .put(JSONObject().put("symbol", "SPY").put("qty", 60).put("avgPrice", 561.2).put("price", 598.42).put("value", 35_905.2).put("pnl", 2233.2))
                .put(JSONObject().put("symbol", "NVDA").put("qty", 40).put("avgPrice", 118.5).put("price", 141.92).put("value", 5676.8).put("pnl", 936.8))
                .put(JSONObject().put("symbol", "AAPL").put("qty", 35).put("avgPrice", 228.4).put("price", 251.33).put("value", 8796.55).put("pnl", 802.55))
                .put(JSONObject().put("symbol", "MSFT").put("qty", 20).put("avgPrice", 455.1).put("price", 448.7).put("value", 8974.0).put("pnl", -128.0))
                .put(JSONObject().put("symbol", "BTC/USD").put("qty", 0.25).put("avgPrice", 92_000).put("price", 101_250).put("value", 25_312.5).put("pnl", 2312.5)))
    }

    private fun news(): JSONArray = JSONArray(listOf(
        Triple("Chipmakers lead as AI spending plans keep growing", "Example News", listOf("NVDA", "AMD")),
        Triple("Stocks edge higher ahead of the holiday-shortened week", "Example Wire", listOf("SPY", "QQQ")),
        Triple("What the latest inflation report means for rates", "Example Daily", listOf("DIA")),
        Triple("Bitcoin holds above \$100,000 as trading volumes rise", "Example Markets", listOf("BTC/USD")),
    ).mapIndexed { i, (h, src, syms) ->
        JSONObject().put("id", i + 1).put("headline", h).put("summary", "An example story for the app's screenshots. Real stories come from the market-data source's news feed.")
            .put("source", src).put("url", "https://example.com/$i").put("created_at", Instant.now().minusSeconds(1800L * (i + 1)).toString()).put("symbols", JSONArray(syms))
    })
}
