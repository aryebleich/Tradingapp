package com.brightolio.app

import android.graphics.Bitmap
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalView
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.runtime.remember
import androidx.compose.foundation.layout.padding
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

    /** A tiny local HTTP server: one answer per connection, then close. */
    private lateinit var server: ServerSocket

    @Before fun start() {
        server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
        thread(isDaemon = true) {
            while (!server.isClosed) {
                val sock = runCatching { server.accept() }.getOrNull() ?: break
                thread(isDaemon = true) {
                    sock.use { c ->
                        val r = c.getInputStream().bufferedReader()
                        val line = r.readLine() ?: return@use
                        while (true) { val h = r.readLine() ?: break; if (h.isEmpty()) break }
                        val target = line.split(" ").getOrElse(1) { "/" }
                        val path = target.substringBefore("?").removePrefix("/api")
                        val q = target.substringAfter("?", "").split("&").mapNotNull { it.split("=", limit = 2).takeIf { p -> p.size == 2 } }
                            .associate { (k, v) -> k to URLDecoder.decode(v, "UTF-8") }
                        val body = Fake.answer(path, q).toString().toByteArray()
                        val o = c.getOutputStream()
                        o.write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n".toByteArray())
                        o.write(body); o.flush()
                    }
                }
            }
        }
        Api.init(RuntimeEnvironment.getApplication())
        Api.base = "http://127.0.0.1:${server.localPort}"
        Api.remember("example-session")
    }

    @After fun stop() { server.close() }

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
        val prefs = Prefs.of(RuntimeEnvironment.getApplication()).apply { welcomed = true; account = "paper"; hideAmounts = false }
        rule.activity.actionBar?.hide()
        rule.setContent {
            BrightolioTheme(if (dark) ThemeMode.Dark else ThemeMode.Light) {
                val view = LocalView.current
                CompositionLocalProvider(LocalHaptics provides remember { Haptics(view) { false } }) {
                    val app = remember { AppState(prefs, JSONObject().put("email", "you@example.com").put("plan", "pro"), {}, {}).also(setup) }
                    CompositionLocalProvider(LocalApp provides app) { MainShell(app) }
                }
            }
        }
        settle()
    }

    private fun bare(content: @androidx.compose.runtime.Composable () -> Unit) {
        rule.activity.actionBar?.hide()
        rule.setContent {
            BrightolioTheme(ThemeMode.Dark) {
                val view = LocalView.current
                CompositionLocalProvider(LocalHaptics provides remember { Haptics(view) { false } }, content = content)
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
    @Test fun welcome() { bare { Welcome {} }; shot("9-welcome") }
    @Test fun signIn() { bare { SignIn(null) {} }; shot("10-sign-in") }

    @Test fun brokers() { app(true) { it.open(Screen.Brokers) }; shot("12-brokers") }
    @Test fun dayTrading() { app(true) { it.open(Screen.DayTrading) }; shot("13-day-trading") }
    @Test fun sectors() { app(true) { it.open(Screen.Sectors) }; shot("14-sectors") }
    @Test fun insiders() { app(true) { it.open(Screen.Insiders) }; shot("15-insiders") }
    @Test fun security() { app(true) { it.open(Screen.Security) }; shot("16-security") }
    @Test fun scanner() { app(true) { it.open(Screen.Scanner) }; shot("11-scanner") }
    @Test fun home() { app(true) {}; shot("1-home-dark") }
    @Test fun homeLight() { app(false) {}; shot("1b-home-light") }
    @Test fun markets() { app(true) { it.tab = Tab.Markets }; shot("2-markets") }
    @Test fun asset() { app(true) { it.open(Screen.Asset("NVDA")) }; shot("3-asset") }
    @Test fun activity() { app(true) { it.tab = Tab.Activity }; shot("4-activity") }
    @Test fun watchlist() { app(true) { it.open(Screen.Watchlist) }; shot("5-watchlist") }
    @Test fun account() { app(true) { it.tab = Tab.Account }; shot("6-account") }
    @Test fun settings() { app(true) { it.open(Screen.Settings) }; shot("7-settings") }
}

/** Made-up example data in the shapes the website's API answers with. */
object Fake {
    private val px = mapOf("SPY" to 598.42, "QQQ" to 521.10, "DIA" to 441.07, "IWM" to 229.55, "BTC/USD" to 101_250.0, "ETH/USD" to 3_912.4,
        "AAPL" to 251.33, "MSFT" to 448.70, "NVDA" to 141.92, "TSLA" to 421.06, "AMZN" to 226.65, "GOOGL" to 191.41, "META" to 610.22, "AMD" to 128.8, "PLTR" to 79.3, "COIN" to 289.9)
    private fun price(s: String) = px[s] ?: 100.0
    private fun pct(s: String) = ((s.hashCode() % 500) / 100.0)

    fun answer(path: String, q: Map<String, String>): Any = when {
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
        path == "/daycoach" -> JSONObject().put("level", "warm").put("score", 3).put("signs", 1).put("planSaved", true).put("pdtEnded", true)
            .put("pdt", JSONArray().put(JSONObject().put("account", "alpaca").put("used", 2)))
        path == "/scanners/run" -> JSONArray(listOf(
            Triple("NVDA", 72.4, 12.1), Triple("PLTR", 66.0, 18.4), Triple("AVGO", 61.2, 7.9), Triple("META", 55.1, 5.6), Triple("AAPL", 48.3, 2.2), Triple("MSFT", 44.0, -1.4), Triple("TSLA", 38.9, -6.3), Triple("INTC", 27.5, -9.8),
        ).map { (sym, rsi, roc) ->
            JSONObject().put("symbol", sym).put("match", true).put("price", price(sym)).put("rsi14", rsi).put("roc1m", roc).put("fromHighPct", if (roc > 5) -1.5 else -12.0)
                .put("aboveSma200", roc > 0).put("goldenCross", roc > 5).put("patterns", JSONArray(if (sym == "AVGO") listOf("bull_engulfing") else emptyList<String>()))
        })
        else -> JSONObject()
    }

    private fun now() = System.currentTimeMillis()

    private fun fullCoach() = JSONObject()
        .put("tilt", JSONObject().put("level", "warm").put("score", 42).put("advice", "Two quick buys after a loss. Take five minutes before the next trade.")
            .put("signs", JSONArray().put(JSONObject().put("text", "A buy within 3 minutes of a losing sale")))
            .put("today", JSONObject().put("trades", 4).put("closed", 3).put("wins", 2).put("losses", 1).put("pnl", 182.4)))
        .put("pdtEnded", true).put("pdtText", "The pattern-day-trader rule ended on June 4, 2026.")
        .put("pdt", JSONArray().put(JSONObject().put("account", "Alpaca").put("used", 2)))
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
