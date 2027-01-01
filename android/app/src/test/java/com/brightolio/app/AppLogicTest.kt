package com.brightolio.app

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/** The number pad's typing rules (order ticket, alerts, two-factor code). */
class KeyInputTest {
    private fun type(keys: String, decimals: Int = 2, maxLen: Int = 10) = keys.fold("") { cur, k -> KeyInput.press(cur, k.toString(), decimals, maxLen) }

    @Test fun digitsAndOneDot() {
        assertEquals("12.5", type("12.5"))
        assertEquals("12.5", type("12..5"))
        assertEquals("0.5", type(".5"))
        assertEquals("7", type("07"))
    }

    @Test fun decimalsAndLengthAreCapped() {
        assertEquals("3.14", type("3.14159"))
        assertEquals("3.1415", type("3.14159", decimals = 4))
        assertEquals("123456", type("1234567", decimals = 0, maxLen = 6))
        assertEquals("12", type("1.2", decimals = 0))
    }

    @Test fun backspace() {
        assertEquals("1", KeyInput.press("12", "⌫"))
        assertEquals("", KeyInput.press("", "⌫"))
        assertEquals("ignored", "5", KeyInput.press("5", "x"))
    }
}

class ChartMathTest {
    @Test fun fingerToIndex() {
        assertEquals(0, ChartMath.indexAt(-20f, 100f, 11))
        assertEquals(5, ChartMath.indexAt(50f, 100f, 11))
        assertEquals(10, ChartMath.indexAt(500f, 100f, 11))
        assertEquals(0, ChartMath.indexAt(50f, 100f, 1))
    }

    @Test fun boundsLeaveRoomAndIncludeTheBaseline() {
        val (lo, hi) = ChartMath.bounds(listOf(10.0, 20.0), baseline = 5.0)
        assertTrue(lo < 5.0 && hi > 20.0)
        val (flo, fhi) = ChartMath.bounds(listOf(7.0, 7.0))
        assertTrue("a flat line still has a height", fhi > flo)
    }

    @Test fun thinKeepsTheLastPoint() {
        val v = (0 until 1000).map { it.toDouble() }
        val idx = ChartMath.thin(v, 100)
        assertTrue(idx.size in 100..101)
        assertEquals(999, idx.last())
        assertEquals((0 until 5).toList(), ChartMath.thin(listOf(1.0, 2.0, 3.0, 4.0, 5.0)))
    }
}

class BadgeAndFormatTest {
    @Test fun badgeIsStableAndShort() {
        assertEquals(Badge.colors("AAPL"), Badge.colors("aapl"))
        assertEquals("BTC", Badge.letters("BTC/USD"))
        assertEquals("GO", Badge.letters("GOOGL"))
        assertEquals("F", Badge.letters("F"))
    }

    @Test fun formats() {
        assertEquals("+$5.00", Fmt.signed(5.0))
        assertEquals("-$5.00", Fmt.signed(-5.0))
        assertEquals("$0.1234", Fmt.price(0.1234))
        assertEquals("$123.40", Fmt.price(123.4))
        assertEquals("1.25M", Fmt.compact(1_250_000.0))
        assertEquals("2.00T", Fmt.compact(2e12))
        assertEquals("0.5", Fmt.qty(0.5))
        assertEquals("3", Fmt.qty(3.0))
        assertEquals("5m ago", Fmt.ago(1_000_000L, 1_000_000L + 5 * 60_000))
        assertEquals("", Fmt.ago(null))
    }
}

/** The API answers, as the website's server sends them. */
class ParseTest {
    @Test fun barsKeepOnlyTheLastSessionOnADayChart() {
        val root = JSONObject("""{"AAPL":[
            {"t":"2026-12-17T15:00:00Z","o":1,"h":2,"l":1,"c":1.5,"v":10},
            {"t":"2026-12-18T15:00:00Z","o":2,"h":3,"l":2,"c":2.5,"v":10},
            {"t":"2026-12-18T16:00:00Z","o":2,"h":3,"l":2,"c":2.7,"v":10}]}""")
        assertEquals(listOf(2.5, 2.7), Parse.bars(root, "AAPL", Range.D1).map { it.c })
        assertEquals(3, Parse.bars(root, "AAPL", Range.M1).size)
        assertTrue(Parse.bars(root, "MSFT", Range.M1).isEmpty())
    }

    @Test fun snapshotsWorkOutTheChange() {
        val s = Parse.snaps(JSONObject("""{"SPY":{"latestTrade":{"p":110},"dailyBar":{"o":101,"h":111,"l":99,"c":109,"v":5000},"prevDailyBar":{"c":100}}}"""))["SPY"]!!
        assertEquals(110.0, s.price!!, 1e-9)
        assertEquals(10.0, s.change!!, 1e-9)
        assertEquals(10.0, s.changePct!!, 1e-9)
        assertEquals(100.0, s.prevClose!!, 1e-9)
    }

    @Test fun moversNewsAndProfiles() {
        val m = Parse.movers(JSONObject("""{"gainers":[{"symbol":"ABC","price":5,"change":1,"percent_change":25}],"losers":[]}"""), "gainers")
        assertEquals("ABC", m.single().symbol)
        assertEquals(25.0, m.single().pct!!, 1e-9)
        val n = Parse.news(JSONArray("""[{"id":7,"headline":" Big news ","source":"benzinga","url":"https://x.test/a","created_at":"2026-12-18T15:00:00Z","symbols":["AAPL"],"images":[{"size":"thumb","url":"https://x.test/t.jpg"}]},{"headline":""}]"""))
        assertEquals(1, n.size)
        assertEquals("Big news", n[0].headline)
        assertEquals("Benzinga", n[0].source)
        assertEquals(Instant.parse("2026-12-18T15:00:00Z").toEpochMilli(), n[0].at)
        val p = Parse.profile(JSONObject("""{"profile":{"ticker":"TQQQ","name":"ProShares","assetType":"Leveraged ETF","sector":"x","headquarters":"y","overview":"z","keyProductsOrHoldings":["a","b"]},"risk":"Leveraged funds reset daily."}"""))!!
        assertEquals("Leveraged funds reset daily.", p.risk)
        assertEquals(listOf("a", "b"), p.holdings)
        assertEquals("Acme", Parse.profile(JSONObject("""{"profile":null,"fallback":{"ticker":"ACME","name":"Acme"}}"""))!!.name)
        assertNull(Parse.profile(JSONObject("""{"profile":null,"fallback":{"ticker":"ACME","name":null}}""")))
    }

    @Test fun accountAndOrders() {
        val a = Parse.account(JSONObject("""{"equity":105000,"cash":5000,"startCash":100000,"positions":[{"symbol":"SPY","qty":2,"avgPrice":500,"price":510,"value":1020,"pnl":20}],
            "history":[{"day":"2026-12-17","equity":104000},{"day":"2026-12-18","equity":105000}]}"""))
        assertEquals(5000.0, a.total!!, 1e-9)
        assertEquals(1000.0, a.day!!, 1e-9)
        assertEquals(2, a.history.size)
        assertTrue("dates become times", a.history[1].first > a.history[0].first)
        assertEquals(1020.0, a.invested, 1e-9)
        val o = Parse.orders(JSONArray("""[{"id":"po3","orderId":3,"symbol":"AAPL","side":"buy","qty":1,"status":"open","source":"limit @ 100 · DAY","at":1766000000000},{"id":9,"symbol":"SPY","side":"sell","qty":1,"price":510,"status":"filled"}]"""))
        assertTrue(o[0].open)
        assertEquals(3L, o[0].paperOrderId)
        assertTrue(!o[1].open)
        assertNull(o[1].paperOrderId)
    }

    @Test fun alertsReadPlainly() {
        val a = Parse.alerts(JSONArray("""[{"id":1,"symbol":"AAPL","op":"above","price":200,"kind":"price","active":1},{"id":2,"symbol":"SPY","op":"below","price":2,"kind":"pct_close","active":0}]"""))
        assertEquals("AAPL rises above $200.00", a[0].describe())
        assertEquals("SPY is down 2% today", a[1].describe())
        assertTrue(!a[1].active)
    }
}

/** The order ticket's types per account and the body it sends (the server checks it again). */
class OrderFormTest {
    @Test fun typesPerAccount() {
        assertEquals(listOf("market", "limit", "stop", "stop_limit"), OrderForm.typesFor("paper"))
        assertEquals(5, OrderForm.typesFor("alpaca").size)
        assertEquals(listOf("market", "limit"), OrderForm.typesFor("schwab"))
        assertTrue(OrderForm.bracketFor("alpaca-live") && OrderForm.bracketFor("alpaca-live", "sell") && OrderForm.bracketFor("paper") && !OrderForm.bracketFor("paper", "sell") && !OrderForm.bracketFor("schwab"))
    }

    @Test fun problems() {
        assertNull(OrderForm.problem("market", "buy", true, 100.0, null, null, null, false, null, null))
        assertEquals("Stop orders take a number of shares", OrderForm.problem("stop", "buy", true, 100.0, null, 90.0, null, false, null, null))
        assertEquals("Enter the stop price", OrderForm.problem("stop_limit", "sell", false, 2.0, 90.0, null, null, false, null, null))
        assertEquals("Enter a trail between 0 and 50%", OrderForm.problem("trailing_stop", "sell", false, 2.0, null, null, 60.0, false, null, null))
        assertEquals("For a buy, take-profit must be above stop-loss", OrderForm.problem("limit", "buy", false, 3.0, 100.0, null, null, true, 90.0, 95.0))
        assertEquals("Brackets need whole shares", OrderForm.problem("market", "buy", false, 1.5, null, null, null, true, 110.0, 95.0))
        assertNull(OrderForm.problem("market", "buy", false, 3.0, null, null, null, true, 110.0, 95.0))
    }

    @Test fun bodies() {
        val s = OrderForm.body("paper", "AAPL", "sell", "stop_limit", false, 2.0, 94.5, 95.0, null, true, false, null, null)
        assertEquals("stop_limit", s.getString("type")); assertEquals(2.0, s.getDouble("qty"), 0.0)
        assertEquals(94.5, s.getDouble("limit_price"), 0.0); assertEquals(95.0, s.getDouble("stop_price"), 0.0); assertEquals("gtc", s.getString("time_in_force"))
        val m = OrderForm.body("paper", "SPY", "buy", "market", true, 250.0, null, null, null, false, false, null, null)
        assertEquals(250.0, m.getDouble("notional"), 0.0); assertTrue(!m.has("time_in_force") && !m.has("qty"))
        val b = OrderForm.body("alpaca", "NVDA", "buy", "limit", false, 3.0, 100.0, null, null, false, true, 115.0, 95.0)
        assertEquals("bracket", b.getString("order_class"))
        assertEquals(115.0, b.getJSONObject("take_profit").getDouble("limit_price"), 0.0); assertEquals(95.0, b.getJSONObject("stop_loss").getDouble("stop_price"), 0.0)
        assertEquals(5.0, OrderForm.body("alpaca", "NVDA", "sell", "trailing_stop", false, 3.0, null, null, 5.0, false, false, null, null).getDouble("trail_percent"), 0.0)
    }
}

class MovingAverageTest {
    @Test fun sma() {
        val a = ChartMath.sma(listOf(1.0, 2.0, 3.0, 4.0, 5.0), 3)
        assertNull(a[0]); assertNull(a[1])
        assertEquals(2.0, a[2]!!, 1e-9); assertEquals(3.0, a[3]!!, 1e-9); assertEquals(4.0, a[4]!!, 1e-9)
    }
}

/** The scanner's parsing, filters and sorting. */
class ScanTest {
    private val rows = Scan.parse(JSONArray("""[
        {"symbol":"NVDA","match":true,"price":120.5,"rsi14":72.4,"roc1m":12.1,"fromHighPct":-1.2,"aboveSma200":true,"goldenCross":true,"patterns":["hammer"]},
        {"symbol":"INTC","match":true,"price":20.1,"rsi14":25.0,"roc1m":-9.5,"fromHighPct":-40.0,"aboveSma200":false,"goldenCross":false,"patterns":[]},
        {"symbol":"XYZ","match":false,"reason":"no data"}
    ]"""))

    @Test fun parses() {
        assertEquals(3, rows.size)
        assertEquals(listOf("hammer"), rows[0].patterns)
        assertNull(rows[2].price); assertEquals("no data", rows[2].reason)
    }

    @Test fun filtersAndSorts() {
        assertEquals(listOf("INTC"), rows.filter { Scan.keep(it, "oversold") }.map { it.symbol })
        assertEquals(listOf("NVDA"), rows.filter { Scan.keep(it, "overbought") && Scan.keep(it, "near_high") }.map { it.symbol })
        assertEquals("NVDA", Scan.sort(rows, "roc1m").first().symbol)
        assertEquals("INTC", Scan.sort(rows.take(2), "rsi").last().symbol)
    }
}

/** The website pages the app draws itself, and the parsing behind those screens. */
class NativeScreensTest {
    @Test fun linksOpenTheAppsOwnScreens() {
        assertEquals(Screen.Brokers, Native.screenFor("/app#/brokers"))
        assertEquals(Screen.Brokers, Native.screenFor("/app#/brokers?connected=tradier"))
        assertEquals(Screen.DayTrading, Native.screenFor("/app#/daytrader"))
        assertEquals(Screen.Security, Native.screenFor("/app#/settings"))
        assertNull(Native.screenFor("/app#/settings?web=1"))
        assertNull(Native.screenFor("/app#/signals")) // still the website page
    }

    @Test fun brokeragesAndMoneyLabels() {
        val b = Brokers.parse(JSONObject("""{"id":"tradier","name":"Tradier","about":"x","kind":"token","connected":true,"live":true,"account":"1234",
            "fields":[{"k":"token","label":"API access token","secret":true},{"k":"sandbox","label":"Sandbox","type":"checkbox"}]}"""))
        assertTrue(b.connected && b.live && b.available)
        assertEquals("1234", b.last4)
        assertEquals(listOf(true, false), b.fields.map { it.secret })
        assertTrue(b.fields[1].checkbox)
        assertEquals("Paper", Brokers.moneyLabel("paper", false))
        assertEquals("Live money", Brokers.moneyLabel("alpaca", true))
        assertEquals("Test money", Brokers.moneyLabel("schwab", false))
    }

    @Test fun dayPlan() {
        val p = DayCoach.planBody("5", "", "15:30", " ORB ", "stops", true)
        assertEquals(5, p.getInt("maxTrades")); assertEquals(0, p.getInt("maxLosers")); assertEquals("ORB", p.getString("setups"))
        assertTrue(DayCoach.validTime("") && DayCoach.validTime("09:45"))
        assertTrue(!DayCoach.validTime("9:45") && !DayCoach.validTime("25:00"))
        assertEquals("Tilt risk high", DayCoach.level("hot"))
    }

    @Test fun sectorsAndInsiders() {
        val s = Research.sectors(JSONObject("""{"categories":[{"name":"Technology","about":"Chips","etf":"XLK","etfChangePct":1.2,"companies":[{"symbol":"AAPL","name":"Apple","price":200,"changePct":-0.5}]}]}"""))
        assertEquals("XLK", s[0].etf); assertEquals(200.0, s[0].companies[0].price!!, 0.0)
        val r = Research.insiders(JSONObject("""{"rows":[{"symbol":"NVDA","insider":"Jane","role":"Director","code":"P","codeName":"Buy","plan10b51":true,"shares":1000,"price":100,"value":100000,"date":"2026-12-01","filed":"2026-12-03","lag":2,"url":"https://www.sec.gov/x"},{"symbol":"X","url":"javascript:1","lag":null}]}"""))
        assertEquals("Buy", r[0].what); assertTrue(r[0].plan); assertEquals(2, r[0].lag)
        assertNull(r[1].url); assertNull(r[1].lag)
        assertEquals("\$100,000", Research.value(100000.0))
        assertTrue(Research.query("S", 7, true, "").startsWith("code=S&days=7&cluster=1"))
    }

    @Test fun passwordsAndDevices() {
        assertTrue(Security.strong("Abcdefgh12"))
        assertTrue(!Security.strong("abcdefgh12") && !Security.strong("Abc12"))
        assertEquals("Brightolio app · Android 15", Security.device("Mozilla/5.0 (Linux; Android 15) BrightolioApp/3.4.1"))
        assertEquals("iPhone", Security.device("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)"))
    }
}

class TradingScreensTest {
    @Test fun nativeLinks() {
        assertEquals(Screen.TradeTools, Native.screenFor("/app#/tradetools"))
        assertEquals(Screen.Options(), Native.screenFor("/app#/options"))
        assertEquals(Screen.Sp500, Native.screenFor("/app#/sp500"))
        assertEquals(Screen.LevTrio, Native.screenFor("/app#/levtrio"))
        assertEquals(Screen.LevOrb, Native.screenFor("/app#/levorb?tab=journal"))
        assertNull(Native.screenFor("/app#/levorb?tab=settings&web=1"))
    }

    @Test fun positionSizeMatchesTheServer() {
        val r = Plan.size(true, 10000.0, 1.0, 50.0, 48.0)
        assertEquals(50.0, r.shares, 0.0); assertEquals(2500.0, r.value, 1e-9); assertEquals(100.0, r.risk, 1e-9)
        val cap = Plan.size(true, 10000.0, 1.0, 50.0, 48.0, maxPositionPct = 20.0)
        assertEquals(40.0, cap.shares, 0.0); assertEquals("the largest position", cap.limitedBy)
        assertEquals(30.0, Plan.size(true, 10000.0, 1.0, 50.0, 47.0, lot = 10.0).shares, 0.0)
        assertEquals(100.0, Plan.size(false, 5000.0, 2.0, 20.0, 21.0).shares, 0.0)
        assertEquals(10.0, Plan.size(true, 300.0, 1.0, 1.3, 1.0).shares, 0.0)
        assertEquals(0.0, Plan.size(true, 100.0, 1.0, 500.0, 490.0).shares, 0.0)
        assertTrue(runCatching { Plan.size(true, 1000.0, 1.0, 10.0, 11.0) }.exceptionOrNull() is Plan.Problem)
    }

    @Test fun rewardToRisk() {
        val r = Plan.rr(true, 100.0, 95.0, listOf(110.0, 115.0), winRatePct = 40.0)
        assertEquals(5.0, r.risk, 1e-9)
        assertEquals(listOf(2.0, 3.0), r.targets.map { it.r })
        assertEquals(33.33, r.targets[0].breakeven, 0.01); assertEquals(0.2, r.targets[0].expectancy!!, 1e-9)
        val cost = Plan.rr(true, 100.0, 95.0, listOf(110.0), cost = 0.5)
        assertEquals(5.5, cost.risk, 1e-9); assertTrue(cost.targets[0].r < Plan.MIN_R)
        assertEquals(2.0, Plan.rr(false, 50.0, 52.0, listOf(46.0)).targets[0].r, 1e-9)
    }

    @Test fun leveragedDecay() {
        assertEquals(0.0, Plan.decayPct(1.0, 20.0, 252), 1e-9)
        val d3 = Plan.decayPct(3.0, 20.0, 252); val d2 = Plan.decayPct(2.0, 20.0, 252)
        assertTrue(d3 > d2 && d2 > 0); assertEquals(11.3, d3, 0.1) // 1 - e^(-3 * 0.04)
    }

    @Test fun optionsChain() {
        val c = Options.chain(JSONObject("""{"underlying":"SPY","spot":101,"expiration":"2027-01-15","dte":25,"expirations":[{"date":"2027-01-15","dte":25}],
            "expectedMove":{"pct":3.2,"oneSd":3.1},"contracts":[
            {"symbol":"C100","type":"call","strike":100,"bid":2,"ask":2.2,"moneyness":"ITM"},{"symbol":"P100","type":"put","strike":100,"bid":1,"ask":1.1,"moneyness":"OTM"},
            {"symbol":"C105","type":"call","strike":105,"bid":0.5,"ask":0.6,"moneyness":"OTM"},{"symbol":"C95","type":"call","strike":95,"bid":6,"ask":6.3,"moneyness":"ITM"}]}"""))
        assertEquals(3.2, c.movePct!!, 0.0)
        val rows = Options.rows(c, 1)
        assertEquals(listOf(95.0, 100.0, 105.0), rows.map { it.first })
        assertEquals("P100", rows[1].third?.symbol); assertNull(rows[2].third)
        val o = Options.order("C100", false, 2, 2.1)
        assertEquals("sell_to_open", o.getString("position_intent")); assertEquals("limit", o.getString("type"))
        assertEquals("600", Options.strike(600.0)); assertEquals("602.5", Options.strike(602.5))
        assertEquals("Unlimited", Options.money("unlimited")); assertEquals("-$12.50", Options.money(-12.5))
    }

    @Test fun sp500AndLeveraged() {
        val b = Sp500.bands(JSONObject("""{"bands":[{"year":1,"p10":900,"p50":1100,"p90":1300}]}"""))
        assertEquals(1100.0, b[0].p50, 0.0)
        assertEquals(28, Sp500.day("28")); assertNull(Sp500.day("31")); assertNull(Sp500.day("0"))
        val p = Lev.positions(JSONObject("""{"positions":[{"symbol":"TQQQ","lev":3,"qty":10,"entry":50,"last":52,"stop":48.4,"status":"open"},
            {"symbol":"SOXL","lev":3,"qty":5,"entry":30,"exit":27.9,"status":"stopped","pnl":-10.5}]}"""))
        assertEquals(52.0, p[0].now!!, 0.0); assertEquals(48.4, p[0].stop!!, 0.0)
        assertEquals(27.9, p[1].now!!, 0.0); assertNull(p[1].stop); assertEquals("Stopped out", Lev.status(p[1].status))
        assertEquals("Nothing yet today.", Lev.orbState(null))
        assertTrue(Lev.orbState(JSONObject("""{"pos":{"qty":12,"symbol":"SPXL","entry":150,"stop":147}}""")).startsWith("In 12 SPXL"))
    }
}

class RiskAndDecayTest {
    @Test fun riskPreviewParses() {
        val v = Risk.parse(JSONObject("""{"symbol":"AAPL","kind":"short","typicalDay":{"usd":12,"pct":0.12},"roughDay":{"usd":24,"pct":0.24},
            "atStop":{"usd":50,"pct":0.5,"price":101,"from":"guard"},"worst":null,"rewardRisk":2.5,"fits":{"riskPct":1,"shares":40},
            "cash":{"after":-200,"borrowed":200},"weight":{"before":0,"after":10},"exposure":{"before":50,"after":60},
            "rules":{"blocked":"Over your 1% rule","notes":["Market closed"]},"warnings":[{"key":"short","text":"No upper limit."}]}"""))
        assertEquals(listOf("A typical day", "A rough day", "At the stop", "Worst case"), v.rows.map { it.name })
        assertTrue(v.rows.last().noLimit); assertTrue(v.rows[2].why.startsWith("your automatic stop-loss"))
        assertEquals("Over your 1% rule", v.blocked); assertEquals(listOf("Market closed"), v.notes); assertEquals(listOf("No upper limit."), v.warnings)
        assertEquals(40, v.fitsShares); assertEquals(200.0, v.borrowed, 0.0)
        val c = Risk.parse(JSONObject("""{"symbol":"AAPL","kind":"close","rules":{"blocked":null,"notes":[]},"warnings":[]}"""))
        assertTrue(c.close); assertNull(c.blocked)
    }

    @Test fun riskPercentAndBody() {
        assertEquals("<0.1%", Risk.pct(0.05)); assertEquals("2.5%", Risk.pct(2.5)); assertEquals("3%", Risk.pct(3.0)); assertEquals("25%", Risk.pct(24.6)); assertEquals("0%", Risk.pct(null))
        val b = Risk.body("paper", "SPY", "buy", true, 500.0, null, 0.0, null)
        assertEquals(500.0, b.getDouble("notional"), 0.0); assertTrue(!b.has("qty") && !b.has("stop") && !b.has("price"))
        val q = Risk.body("alpaca", "SPY", "sell", false, 3.0, 600.0, 610.0, 580.0)
        assertEquals(3.0, q.getDouble("qty"), 0.0); assertEquals(610.0, q.getDouble("stop"), 0.0); assertEquals(580.0, q.getDouble("target"), 0.0)
    }

    @Test fun holdingCalculator() {
        assertTrue(Decay.validDay("2026-06-22")); assertTrue(!Decay.validDay("2026-13-01")); assertTrue(!Decay.validDay("22/06/2026"))
        assertEquals("/tools/decay?symbol=TQQQ&from=2026-06-22&to=", Decay.path("TQQQ", "2026-06-22", ""))
        val h = Decay.parse(JSONObject("""{"symbol":"TQQQ","leverage":3,"plain":"QQQ","from":"a","to":"b","days":5,"fund":-4.2,"index":1,"simple":3,"gap":-7.2,
            "path":-6,"rest":-1.2,"worstDrop":-9,"volUsed":20,"holds":[{"name":"1 week","flat":-0.48}],"points":[{"fund":0,"simple":0},{"fund":-4.2,"simple":3}],"riskNote":"r"}"""))
        assertEquals(listOf(100.0, 95.8), h.fundLine.map { Math.round(it * 10) / 10.0 }); assertEquals(listOf("1 week" to -0.48), h.holds)
        assertEquals("-4.20%", Decay.pct(-4.2)); assertEquals("+3.00 points", Decay.points(3.0))
    }
}

class ReadyAndWidgetTest {
    @Test fun checklist() {
        val r = Readiness.parse(JSONObject("""{"items":[{"key":"trades","ok":true,"name":"20 finished practice trades","note":"20 of 20","href":"#/dashboard"},
            {"key":"mfa","ok":false,"name":"Two-factor","note":"Protects","href":"#/security"}],"done":1,"total":2,"note":"Not a promise."}"""))!!
        assertEquals(1, r.done); assertEquals(2, r.total); assertTrue(r.items[0].ok && !r.items[1].ok)
        assertEquals("/app#/security", Readiness.path(r.items[1].href))
        assertEquals(Screen.Security, Native.screenFor(Readiness.path(r.items[1].href)))
        assertNull(Readiness.parse(null)); assertNull(Readiness.parse(JSONObject("""{"items":[]}""")))
        val v = Risk.parse(JSONObject("""{"symbol":"SPY","kind":"long","ready":{"items":[{"key":"a","ok":false,"name":"n","note":"x","href":"#/risk"}],"done":0,"total":1,"note":"y"},"rules":{},"warnings":[]}"""))
        assertEquals(0, v.ready?.done)
        assertNull(Risk.parse(JSONObject("""{"symbol":"SPY","kind":"long","ready":null}""")).ready)
    }

    @Test fun widgetText() {
        val a = Account(10500.0, 2000.0, 10000.0, 10400.0, false, emptyList(), emptyList())
        val shown = WidgetData.text(true, "Paper", false, a, hide = false, strategies = "x", now = 0)
        assertEquals("Brightolio · Paper", shown.title); assertTrue(shown.value.contains("10,500")); assertTrue(shown.day.contains("100")); assertEquals(true, shown.up)
        val hidden = WidgetData.text(true, "Alpaca", true, a, hide = true, strategies = "x", now = 0)
        assertEquals(WidgetData.HIDDEN, hidden.value); assertTrue(!hidden.day.contains("100.00")); assertTrue(hidden.title.endsWith("(real money)"))
        assertEquals("Sign in", WidgetData.text(false, "Paper", false, null, false, "", 0).value)
        assertEquals("ETF trio on · Breakout on, live", WidgetData.strategies(true, true, true))
        assertEquals("Breakout off", WidgetData.strategies(null, false))
        assertEquals("Strategies: open the app", WidgetData.strategies(null, null))
    }
}

class FeaturesAndWhyTest {
    @Test fun allFiftyNine() {
        assertEquals((1..59).toList(), Features.ALL.map { it.n })
        assertEquals(59, Features.count(Features.State.Built) + Features.count(Features.State.Part) + Features.count(Features.State.Missing))
        // Every website target is a real route, and "In the app" ones open the app's own screen (or an @ screen).
        for (f in Features.ALL) f.target?.let { t -> assertTrue(t, t.startsWith("@") || t.startsWith("/app#/")); if (f.native && t.startsWith("/app#/")) assertTrue(t, Native.screenFor(t) != null) }
        assertTrue(Features.ALL.filter { it.state == Features.State.Missing }.all { it.target == null })
        assertTrue(Features.ALL.none { it.note.contains("guarantee", true) || it.note.contains("profit", true) && !it.note.contains("never profit") })
    }

    @Test fun whyIsNeverInvented() {
        val (list, note) = Why.parse(JSONObject("""{"trades":[{"symbol":"SPY","side":"buy","qty":2,"price":580.5,"at":1766000000000,"by":"Leveraged ETF trio","text":"SPY closed above its 200-day average.","saved":true},
            {"symbol":"QQQ","side":"sell","qty":1,"price":500,"at":1766000000000,"by":"","text":"Sent by an automation. The values behind it were not saved with this trade.","saved":false}],"note":"It explains the rule."}"""))
        assertEquals(2, list.size); assertTrue(list[0].saved); assertTrue(!list[1].saved); assertEquals("Automation", list[1].by)
        assertEquals("Sent by an automation. The values behind it were not saved with this trade.", list[1].text); assertEquals("It explains the rule.", note)
        assertTrue(Why.parse(JSONObject("{}")).first.isEmpty())
    }

    @Test fun weeklyReview() {
        val r = Coach.parse(JSONObject("""{"thisWeek":{"trades":3,"pnl":120.5,"wins":2,"losses":1},"lastWeek":{"trades":0,"pnl":0,"wins":0,"losses":0},
            "findings":[{"key":"revenge","tone":"warn","n":4,"text":"4 trades within an hour of a loss."}],"autos":[{"name":"Rule bot","buys":2,"sells":1,"closed":1,"pnl":-5,"last":{"text":"RSI was 27","saved":true}}],"trades":9,"min":3,"note":"Your own trades."}"""))
        assertEquals("3 closed · 2 gained, 1 lost · +$120.50", Coach.line(r.thisWeek, false)); assertEquals("3 closed · 2 gained, 1 lost", Coach.line(r.thisWeek, true))
        assertEquals("No closed trades", Coach.line(r.lastWeek, false)); assertEquals(4, r.findings[0].n); assertEquals("RSI was 27", r.autos[0].last); assertTrue(r.autos[0].lastSaved)
    }
}

class StrategiesAndPerformanceTest {
    @Test fun strategies() {
        val b = Strategies.parse(JSONObject("""{"limits":{"saved":25,"auto":10},"strategies":[{"id":1,"name":"Momentum","ready":true,"account":"paper","allocation":40,"mode":"auto","lastResult":{"summary":"BUY 6 NVDA"},"reality":{"status":"drifting","days":30,"throttle":true}},
            {"id":2,"name":"New","ready":false,"account":"alpaca","mode":"manual","lastRun":null,"reality":{"status":"learning","days":0}}]}"""))
        assertEquals(2, b.list.size); assertEquals(25, b.saved); assertEquals("BUY 6 NVDA", b.list[0].lastSummary); assertNull(b.list[1].lastRun)
        assertEquals("Drifting", Strategies.reality(b.list[0].reality).first); assertTrue(Strategies.reality(b.list[0].reality).second.contains("cut back"))
        assertEquals("Learning" to "Collecting live results.", Strategies.reality(b.list[1].reality))
        assertEquals(listOf("By hand", "Approve", "By itself"), Strategies.MODES.map { Strategies.modeLabel(it) })
        val p = Strategies.pending(JSONArray("""[{"id":2,"name":"Rotation","account":"paper","orders":[{"side":"buy","qty":14,"ticker":"XLK","price":241.2}]}]"""))
        assertEquals("BUY 14 XLK · about $241.20", Strategies.orderLine(p[0].orders[0]))
        assertEquals(Screen.Strategies, Native.screenFor("/app#/strategies")); assertNull(Native.screenFor("/app#/strategies?web=1"))
    }

    @Test fun performanceAndBriefing() {
        val v = Perf.parse(JSONObject("""{"twr":{"series":[{"twr":0},{"twr":1.5}],"total":1.5,"annualized":null},"stats":{"trades":3,"winRate":66.7,"profitFactor":null,"avgHoldDays":0.5,"byWeekday":[{"key":"Monday","trades":2,"pnl":40}]},"bySymbol":[{"symbol":"SPY","total":12}]}"""))
        assertEquals(listOf(0.0, 1.5), v.twr); assertEquals("-", Perf.factor(v.stats.profitFactor)); assertEquals("12 h", Perf.hold(v.stats.avgHoldDays)); assertEquals("2.5 days", Perf.hold(2.5))
        val j = Perf.journal(JSONObject("""{"moods":["calm"],"trips":[{"symbol":"SPY","pnl":5,"exitFill":9,"closedAt":1766000000000}]}"""))
        assertEquals(9, j.trips[0].exitFill); assertEquals("", j.trips[0].note); assertEquals(listOf("calm"), j.moods)
        assertEquals("calm", Perf.noteBody(" ok ", "a, b", "calm").optString("mood")); assertEquals(Screen.Performance, Native.screenFor("/app#/insights"))
        val l = Briefing.lines(JSONObject("""{"session":{"state":"open","label":"Market open","minutesToClose":134},"positions":[{"symbol":"NVDA","pnlPct":18.4},{"symbol":"AAPL","pnlPct":-2.7}]}"""), JSONArray("[{}]"), hide = false)
        assertEquals(listOf("market", "approve", "holdings"), l.map { it.key }); assertEquals("Closes in 2 h 14 min", l[0].body); assertEquals("1 strategy is waiting for you", l[1].title)
        assertTrue(l[2].body.startsWith("NVDA +18.40%")); assertEquals("Amounts hidden", Briefing.lines(JSONObject("""{"positions":[{"symbol":"A","pnlPct":1}]}"""), null, true)[0].body)
    }
}

class DeskMarginPauseTest {
    @Test fun watchSync() {
        assertEquals(listOf("SPY", "QQQ"), WatchSync.toPush(listOf("spy", "QQQ", "AAPL"), listOf("AAPL")))
        assertEquals(emptyList<String>(), WatchSync.toPush(listOf("X"), (1..30).map { "S$it" }))
        assertEquals(listOf("QQQ", "AAPL", "TSLA"), WatchSync.merge(listOf("QQQ", "GONE", "AAPL"), listOf("AAPL", "TSLA", "QQQ")))
    }

    @Test fun deskAndMargin() {
        val v = Desk.parse(JSONObject("""{"session":{"state":"open","label":"Market open","minutesToClose":30},"killed":true,"money":{"equity":1000,"today":-5},"positions":[{"symbol":"SPY","qty":1,"pnlPct":2}],
            "movers":{"gainers":[{"symbol":"A","pct":3}],"losers":[]},"engines":[{"id":"intraday","name":"AI intraday","on":true,"href":"bots/intraday"}]}"""))
        assertTrue(v.killed); assertEquals("Market open · Closes in 30 min", v.session); assertEquals(1, v.gainers.size); assertEquals("paper", v.engines[0].account)
        assertEquals(Screen.Desk, Native.screenFor("/app#/active")); assertNull(Native.screenFor("/app#/active?web=1")); assertEquals(Screen.Margin, Native.screenFor("/app#/margin"))
        val m = Margin.parse(JSONObject("""{"equity":10000,"loan":0,"short":0,"cushionPct":70,"qualifies":{"margin":true,"shorting":false},"positions":[],"rules":{"explain":[["A","b"]]}}"""))
        assertEquals("No borrowing", Margin.cushion(m).first); assertEquals(listOf("A" to "b"), m.rules)
        assertEquals("Close to a margin call", Margin.cushion(m.copy(loan = 5000.0, cushionPct = 8.0)).first)
        assertEquals("Thin cushion", Margin.cushion(m.copy(loan = 5000.0, cushionPct = 20.0)).first)
    }

    @Test fun pause() {
        val v = Pause.parse(JSONObject("""{"settings":{"dates":[{"from":"2027-01-15","to":"2027-01-19","note":"Trip"}],"fomc":true,"earnings":"all"},"today":null,"next":[],"earningsReady":false,"max":30}"""))
        assertNull(v.today); assertEquals("all", v.earnings); assertEquals("2027-01-15 to 2027-01-19", Pause.span(v.dates[0].from, v.dates[0].to)); assertEquals("2027-01-15", Pause.span("2027-01-15", "2027-01-15"))
        val b = Pause.body(v.dates + Pause.Range("2027-02-01", "", ""), false, "stock")
        assertEquals(2, b.getJSONArray("dates").length()); assertEquals("2027-02-01", b.getJSONArray("dates").getJSONObject(1).getString("to")); assertEquals(false, b.getBoolean("fomc")); assertEquals("stock", b.getString("earnings"))
        assertTrue(Pause.validDay("2027-01-15")); assertTrue(!Pause.validDay("2027-02-30")); assertTrue(!Pause.validDay("Jan 5"))
    }
}

class XrayTest {
    @Test fun parse() {
        val v = Xray.parse(JSONObject("""{"equity":1000,"loan":0,"shorts":[],"holdings":[{"symbol":"SPY"},{"symbol":"TQQQ"}],"byKind":[{"name":"Funds","pct":60}],
          "concentration":{"warnings":["w"]},"risk":{"beta":1.2},"exposure":{"net":1500,"netPct":150,"funds":[{"symbol":"TQQQ","times":3,"tracks":"Nasdaq-100","value":250,"acts":750}],"groups":[{"name":"S&P 500","symbols":["SPY"],"acts":750,"pct":75}]},
          "correlations":{"symbols":["SPY","TQQQ"],"matrix":[[null,0.9],[0.9,null]],"average":0.9,"closest":{"a":"SPY","b":"TQQQ","corr":0.9},"loosest":{"a":"SPY","b":"TQQQ","corr":0.9},"skipped":["X"]},
          "benchmarks":{"days":252,"rows":[{"name":"60% stocks, 40% bonds","returnPct":8}]},"scenarios":[{"name":"Market falls 10%","loss":-150,"pct":-15}]}"""))
        assertEquals(2, v.holdings); assertEquals(3.0, v.funds[0].times, 0.0); assertEquals(listOf("SPY"), v.groups[0].symbols)
        assertNull(v.corr!!.matrix[0][0]); assertEquals(0.9, v.corr!!.matrix[0][1]!!, 0.0); assertEquals(listOf("X"), v.corr!!.skipped)
        assertEquals(252, v.benchDays); assertEquals("60% stocks, 40% bonds", v.bench[0].name); assertEquals(listOf("w"), v.warnings)
        val e = Xray.parse(JSONObject("""{"equity":0,"holdings":[],"shorts":[],"correlations":null,"benchmarks":null}"""))
        assertNull(e.corr); assertTrue(e.bench.isEmpty()); assertEquals(0, e.holdings)
        assertEquals(Screen.Xray, Native.screenFor("/app#/riskview"))
    }

    @Test fun words() {
        assertEquals("Move almost as one", Xray.together(0.93)); assertEquals("Mostly independent", Xray.together(0.0))
        assertEquals("Tend to move opposite", Xray.together(-0.5)); assertEquals("Not enough history", Xray.together(null))
        assertTrue(Xray.LEVERAGED_NOTE.contains("lose most of their value"))
        assertEquals("+21%", Xray.whole(21.4, true)); assertEquals("-14%", Xray.whole(-14.2, false)); assertEquals("–", Xray.whole(null, true))
    }
}

class BacktestTest {
    @Test fun bodyAndParse() {
        val b = Backtest.body(" spy ", Backtest.PRESETS[1], "2021-01-01", "8", "")
        assertEquals("SPY", b.getString("symbol")); assertEquals("RSI(14) < 30\nClose > SMA(200)", b.getString("entry")); assertEquals(8.0, b.getDouble("sl"), 0.0); assertEquals(0.0, b.getDouble("tp"), 0.0)
        val r = Backtest.parse(JSONObject("""{"symbol":"SPY","holding":false,"m":{"ret":50,"bh":80,"dd":12,"trades":4,"win":50,"exposure":60},
          "curve":[{"d":"2016-01-04","eq":10000,"bh":10000},{"d":"2016-01-05","eq":10100,"bh":10200}],
          "trades":[{"entryDate":"2016-02-01","exitDate":"2016-03-01","pnlPct":2,"reason":"exit rule"},{"entryDate":"2017-02-01","exitDate":"2017-03-01","pnlPct":-1,"reason":"stop loss"}],
          "projection":{"p5":-10,"median":5,"p95":20,"probLoss":30},"walkForward":{"beatRate":25,"folds":[{"from":"2017-01-02","to":"2018-01-02","ret":5,"bh":9}]}}"""))
        assertEquals(2, r.curve.size); assertEquals("2017-02-01", r.recent[0].entryDate); assertEquals(30.0, r.probLoss!!, 0.0); assertEquals(1, r.folds.size)
        assertTrue(Backtest.verdict(r).startsWith("Simply holding SPY did better, by 30 points"))
        assertTrue(Backtest.verdict(r.copy(ret = 90.0)).contains("Past results don't predict"))
        assertEquals("The rules never traded in this period.", Backtest.verdict(r.copy(trades = 0)))
        val none = Backtest.parse(JSONObject("""{"m":{},"projection":null,"walkForward":null}"""))
        assertNull(none.median); assertTrue(none.folds.isEmpty())
        assertEquals(Screen.Backtest, Native.screenFor("/app#/backtest")); assertNull(Native.screenFor("/app#/backtest?web=1"))
    }
}

class SignalsTest {
    @Test fun parseAndWords() {
        val v = Signals.parse(JSONObject("""{"day":"2026-12-23","total":9,"shown":3,"signals":[{"symbol":"NVDA","setup":"trend_pullback","setupName":"Pullback in a strong trend","win_rate":64.2,"avg_return":3.1,"samples":212,"entry":100,"stop":95,"target":110,"horizon":10}],
          "auto":{"enabled":false,"account":"paper","perTradeUsd":500,"maxOpen":3,"minWinRate":60},"limits":{"signalAuto":"paper"},"trades":[{"symbol":"AMD","status":"target","qty":2,"entry":10,"exit_price":11,"account":"paper"}]}"""))
        assertEquals(1, v.signals.size); assertEquals("Pullback in a strong trend", v.signals[0].setup); assertEquals(9, v.total); assertEquals("paper", v.autoAllowed)
        assertEquals("Rose 64% of 212 past times within 10 trading days, by +3.10% on average.", Signals.record(v.signals[0]))
        assertEquals("Risk \$5.00 to make \$10.00 a share (1 : 2.0)", Signals.ratio(v.signals[0]))
        assertNull(Signals.ratio(v.signals[0].copy(stop = 101.0)))
        assertEquals("Hit target", Signals.statusWord("target")); assertEquals("Not placed", Signals.statusWord("failed"))
        val b = Signals.autoBody(v.auto, true)
        assertEquals(true, b.getBoolean("enabled")); assertEquals("paper", b.getString("account")); assertEquals(3, b.getInt("maxOpen")); assertEquals(60.0, b.getDouble("minWinRate"), 0.0)
        assertEquals(Screen.Signals, Native.screenFor("/app#/aisignals")); assertNull(Native.screenFor("/app#/signals"))
        assertTrue(Signals.parse(JSONObject("{}")).signals.isEmpty())
    }
}

class BracketTemplatesTest {
    // The same cases give the same answers in public/bracket-core.js.
    @Test fun matchesTheWebsite() {
        val t = Brackets.Template("x", 2.0, 4.0, 0.5)
        assertEquals(Brackets.Plan(98.0, 104.0, 250, false), Brackets.planOf(t, 100.0, "buy", 100000.0, 100000.0))
        assertEquals(Brackets.Plan(98.0, 104.0, 10, true), Brackets.planOf(t, 100.0, "buy", 100000.0, 1000.0))
        assertEquals(Brackets.Plan(0.51, 0.48, null, false), Brackets.planOf(t.copy(riskPct = 0.0), 0.5, "sell", 1.0, 1.0))
        assertNull(Brackets.planOf(t, null, "buy", 1.0, 1.0))
        val o = Brackets.outcome(100.0, 98.0, 104.0, 250.0, "buy")!!
        assertEquals(500.0, o.loss, 1e-9); assertEquals(1000.0, o.gain, 1e-9); assertEquals(2.0, o.rr, 1e-9)
        assertNull(Brackets.outcome(100.0, 101.0, 104.0, 1.0, "buy"))
    }

    @Test fun parse() {
        val (list, examples) = Brackets.parse(JSONObject("""{"templates":[{"name":"Example: close","stopPct":2,"targetPct":4,"riskPct":0.5},{"name":"","stopPct":1,"targetPct":1}],"examples":true}"""))
        assertEquals(1, list.size); assertTrue(examples)
        assertEquals("Stop 2% · target 4% · risk 0.5% of the account", Brackets.describe(list[0]))
    }
}

class EarningsSoonTest {
    private val today = java.time.LocalDate.parse("2026-12-23")
    private fun next(d: String, est: Boolean = false) = JSONObject().put("date", d).put("estimated", est)

    @Test fun warns() {
        assertEquals("NVDA reports earnings on Sat Dec 26 (in 3 days). Prices often jump or drop sharply after a report.",
            EarningsSoon.warning("NVDA", next("2026-12-26"), "buy", false, false, today))
        assertEquals("AAPL is expected to report earnings around Thu Dec 24 (tomorrow, an estimate). The price can gap past a stop overnight, so a stop can fill well past its price.",
            EarningsSoon.warning("AAPL", next("2026-12-24", true), "buy", true, false, today))
        assertTrue(EarningsSoon.warning("MSFT", next("2026-12-23"), "sell", false, false, today)!!.contains("(today)"))
        assertTrue(EarningsSoon.warning("MSFT", next("2026-12-23"), "sell", false, false, today)!!.endsWith("either way."))
    }

    @Test fun quiet() {
        assertNull(EarningsSoon.warning("NVDA", next("2027-01-05"), "buy", false, false, today))
        assertNull(EarningsSoon.warning("NVDA", next("2026-12-20"), "buy", false, false, today))
        assertNull(EarningsSoon.warning("BTC/USD", next("2026-12-24"), "buy", false, false, today))
        assertNull(EarningsSoon.warning("NVDA", null, "buy", false, false, today))
        assertNull(EarningsSoon.warning("NVDA", JSONObject().put("date", "soon"), "buy", false, false, today))
    }
}

class TrendAlertTest {
    @Test fun wording() {
        val a = Parse.alerts(org.json.JSONArray("""[{"id":1,"symbol":"AAPL","op":"above","price":336.74,"kind":"trend","line":"{\"a\":{\"t\":1,\"p\":300},\"b\":{\"t\":2,\"p\":310}}","active":1}]"""))
        assertEquals("AAPL crosses above a trend line you drew", a[0].describe())
        assertEquals("AAPL falls below \$100.00", a[0].copy(kind = "price", op = "below", price = 100.0).describe())
    }
}

class LiveTest {
    @Test fun readsEvents() {
        val r = LiveParse.Reader()
        val lines = listOf("event: hello", "data: {\"live\":true}", "", ": ping", "", "data: [{\"symbol\":\"nvda\",\"price\":141.5},{\"symbol\":\"AAPL\",\"bid\":200.1,\"ask\":200.2}]", "")
        val events = lines.mapNotNull { r.line(it) }
        assertEquals(listOf("hello", "message"), events.map { it.name })
        val ups = LiveParse.updates(events[1].data, 7)
        assertEquals(Tick("NVDA", 141.5, null, null, 7), ups[0])
        assertEquals(200.1, ups[1].bid!!, 1e-9)
        assertTrue(LiveParse.updates("not json", 1).isEmpty())
    }

    @Test fun mergesAndRecomputes() {
        val a = Tick("NVDA", 140.0, 139.9, 140.1, 1)
        assertEquals(Tick("NVDA", 140.0, 139.8, 140.1, 2), LiveParse.merge(a, Tick("NVDA", null, 139.8, null, 2)))
        val snap = Snap("NVDA", 138.0, 2.0, 1.47, null, null, null, 136.0, null)
        val s = LiveParse.withLive(snap, Tick("NVDA", 142.8, null, null, 3))!!
        assertEquals(142.8, s.price!!, 1e-9); assertEquals(6.8, s.change!!, 1e-9); assertEquals(5.0, s.changePct!!, 1e-9)
        assertEquals(snap, LiveParse.withLive(snap, null))
        assertEquals(99.0, LiveParse.withLive(null, Tick("X", 99.0, null, null, 1))!!.price!!, 1e-9)
    }

    @Test fun backoffAndSymbols() {
        assertEquals(1000L, LiveParse.backoffMs(0, 0)); assertEquals(8000L, LiveParse.backoffMs(3, 0)); assertEquals(30_000L, LiveParse.backoffMs(9, 0))
        assertEquals(listOf("AAPL", "BTC/USD", "NVDA"), LiveParse.symbolsParam(listOf("nvda", "AAPL", "btc/usd", "aapl", "bad symbol!")))
    }
}

class ShortcutsTest {
    @Test fun parses() {
        assertEquals(Shortcuts.Go.Trade, Shortcuts.parse("brightolio://open?go=trade"))
        assertEquals(Shortcuts.Go.Watchlist, Shortcuts.parse("brightolio://open?go=watchlist"))
        assertEquals(Shortcuts.Go.Asset("BTC/USD"), Shortcuts.parse(Shortcuts.assetLink("btc/usd")))
        assertNull(Shortcuts.parse("brightolio://open?go=asset&symbol=DROP%20TABLE"))
        assertNull(Shortcuts.parse("brightolio://signin?code=1"))
        assertNull(Shortcuts.parse("https://open?go=trade"))
        assertNull(Shortcuts.parse("brightolio://open?go=buy-everything"))
        assertNull(Shortcuts.parse(null))
    }
}

class CompactTest {
    @Test fun decides() {
        assertTrue(Compact.decide(LayoutMode.Auto, 360f, 640f))   // the 4-inch terminal
        assertFalse(Compact.decide(LayoutMode.Auto, 411f, 891f))  // a typical phone
        assertTrue(Compact.decide(LayoutMode.Auto, 320f, 800f))   // very narrow
        assertTrue(Compact.decide(LayoutMode.Terminal, 411f, 891f))
        assertFalse(Compact.decide(LayoutMode.Standard, 360f, 640f))
        assertEquals(165.6f, Compact.chart(androidx.compose.ui.unit.Dp(230f), true).value, 0.01f)
        assertEquals(230f, Compact.chart(androidx.compose.ui.unit.Dp(230f), false).value, 0.01f)
        assertTrue(Compact.KEY_DP >= 48)
    }
}

class KioskTest {
    @Test fun pinsAndExplains() {
        assertTrue(Kiosk.shouldPin(kiosk = true, pinned = false))
        assertFalse(Kiosk.shouldPin(kiosk = true, pinned = true))
        assertFalse(Kiosk.shouldPin(kiosk = false, pinned = false))
        assertTrue(Kiosk.note(true, true).contains("screen lock"))
        assertTrue(Kiosk.note(false, false).startsWith("For a Brightolio terminal"))
    }
}

class AppLinksTest {
    private val base = "https://app.brightolio.com"

    @Test fun onlyOurLinks() {
        assertEquals("/app#/strategies", Links.pathOf("https://app.brightolio.com/app#/strategies", base))
        assertEquals("/app#/trade?symbol=NVDA", Links.pathOf("https://APP.brightolio.com/app#/trade?symbol=NVDA", base))
        assertEquals("/app", Links.pathOf("https://app.brightolio.com/app", base))
        // SNAP-02: the return from a broker's sign-in keeps its answer, and the website's page finishes it.
        assertEquals("/app?snap=abc&status=SUCCESS", Links.pathOf("https://app.brightolio.com/app?snap=abc&status=SUCCESS", base))
        assertEquals("/app", Links.pathOf("https://app.brightolio.com/app?utm=x", base))
        assertNull(Links.pathOf("https://evil.example/app?snap=abc", base))
        assertEquals(Links.Target.Open(Screen.Web("/app?snap=abc")), Links.target("/app?snap=abc"))
        assertNull(Links.pathOf("http://app.brightolio.com/app#/x", base))
        assertNull(Links.pathOf("https://evil.example/app#/x", base))
        assertNull(Links.pathOf("https://app.brightolio.com.evil.example/app#/x", base))
        assertNull(Links.pathOf("https://app.brightolio.com/apps", base))
        assertNull(Links.pathOf(null, base))
    }

    @Test fun picksTheScreen() {
        assertEquals(Links.Target.Tab(Tab.Home), Links.target("/app"))
        assertEquals(Links.Target.Tab(Tab.Activity), Links.target("/app#/orders"))
        assertEquals(Links.Target.Open(Screen.Inbox), Links.target("/app#/inbox"))
        assertEquals(Links.Target.Asset("NVDA"), Links.target("/app#/chart?symbol=nvda"))
        assertEquals(Links.Target.Trade("BTC/USD"), Links.target("/app#/trade?symbol=BTC%2FUSD"))
        assertEquals(Links.Target.Tab(Tab.Home), Links.target("/app#/trade?symbol=%3Cscript%3E"))
        assertEquals(Links.Target.Open(Screen.Strategies), Links.target("/app#/strategies"))
        assertEquals(Links.Target.Open(Screen.Web("/app#/funding?ok=1")), Links.target("/app#/funding?ok=1"))
    }

    @Test fun readsTheInbox() {
        val (list, unread) = Inbox.parse(JSONObject("""{"messages":[{"id":7,"kind":"alerts","title":"NVDA rose above $150","body":"Now $150.20","link":"/app#/chart?symbol=NVDA","at":"2026-12-24T15:00:00.000Z","read":false},{"id":6,"kind":"orders","title":"","body":"","link":"https://app.brightolio.com/app#/orders","at":"2026-12-24 14:00:00","read":true}],"more":false,"unread":1}"""))
        assertEquals(1, unread); assertEquals(2, list.size)
        assertEquals(1798124400000L, list[0].atMs); assertEquals("Brightolio", list[1].title); assertTrue(list[1].atMs != null)
        assertEquals("Alert", Inbox.kindWord("alerts"))
        assertEquals("/app#/chart?symbol=NVDA", Inbox.pathOfLink(list[0].link))
        assertNull(Inbox.pathOfLink(""))
    }
}

class CatalogTest {
    @Test fun everyPageOnceAndSwitchedOffLeftOut() {
        val keys = Catalog.ALL.map { it.key }
        assertTrue(keys.size > 100)
        assertEquals(keys.size, keys.toSet().size)
        val hide = Catalog.hidden(JSONObject("""{"hide":["bots","options"]}"""))
        val shown = Catalog.visible(hide).flatMap { it.pages }.map { it.key }
        assertFalse("bots" in shown); assertFalse("options" in shown); assertTrue("aibots" in shown)
        assertTrue(Catalog.isOff(hide, "optionschain"))
        assertEquals(emptySet<String>(), Catalog.hidden(null))
    }

    @Test fun searchAndNative() {
        val hits = Catalog.visible(emptySet(), "tax").flatMap { it.pages }.map { it.key }
        assertTrue("tax" in hits && "taxpilot" in hits)
        assertTrue(Catalog.visible(emptySet(), "zzzz").isEmpty())
        val byKey = Catalog.ALL.associateBy { it.key }
        assertTrue(byKey.getValue("riskview").native); assertTrue(byKey.getValue("orders").native)
        assertTrue(byKey.getValue("bots").native); assertTrue(byKey.getValue("earn").native); assertTrue(byKey.getValue("accounts").native); assertTrue(byKey.getValue("research").native); assertTrue(byKey.getValue("analyze").native); assertEquals(Screen.SupportInbox, Admin.screenOf("admin-support")); assertEquals(Screen.Admins, Admin.screenOf("admin-admins")); assertEquals(Screen.Admins, Native.screenFor("/app#/admin-admins")); assertEquals(Screen.AdminMoney, Admin.screenOf("admin-money")); assertFalse(byKey.getValue("congress").native)
    }
}

class AssistantTest {
    @Test fun readsAnAnswerWithItsEvidenceAndOrder() {
        val m = Assistant.parse(JSONObject("""{"reply":"Ready.","evidence":{"confidenceText":"Fairly sure.","basis":["live quote"],"notAdvice":"Not advice."},"order":{"symbol":"aapl","side":"buy","qty":1,"type":"market","summary":"Buy 1 AAPL at market"}}"""))
        assertEquals("Ready.", m.text)
        assertEquals("Fairly sure. Based on: live quote. Not advice.", m.evidence)
        assertEquals("AAPL", m.order?.symbol); assertFalse(m.order!!.live)
        assertTrue(Assistant.parse(JSONObject("""{"reply":"x","order":{"symbol":"TSLA","side":"sell","live":true}}""")).order!!.live)
        assertEquals("(no answer)", Assistant.parse(JSONObject("{}")).text)
    }

    @Test fun sendsTheLastTwenty() {
        val list = (1..25).map { Assistant.Msg(if (it % 2 == 1) "user" else "assistant", "m$it") }
        val a = Assistant.body(list).getJSONArray("messages")
        assertEquals(20, a.length()); assertEquals("m25", a.getJSONObject(19).getString("content"))
    }
}

class EventsTest {
    @Test fun readsTheMonth() {
        val m = Events.parse(JSONObject("""{"ym":"2026-12","enabled":true,"held":["AAPL"],"earnings":[{"date":"2026-12-08","symbol":"AAPL","when":"amc","epsEstimate":2.345},{"date":"2026-12-08","symbol":"MSFT"}],"ipos":[{"date":"2026-12-11","name":"Nova","symbol":"NOVA"}],"actions":[{"date":"2026-12-05","symbol":"KO","type":"Dividend","detail":"$0.51/sh"},{"date":"","symbol":"X","type":"Split"}],"tradingDays":[{"date":"2026-12-24","open":"09:30","close":"13:00"},{"date":"2026-12-23","open":"09:30","close":"16:00"}]}"""))
        val dec8 = m.events.getValue("2026-12-08")
        assertEquals(Events.Kind.EarnHeld, dec8[0].kind); assertEquals("AAPL earnings", dec8[0].title); assertEquals("amc · EPS est. $2.35", dec8[0].detail); assertEquals("1:00 PM", Events.clock("13:00"))
        assertEquals(Events.Kind.Div, m.events.getValue("2026-12-05")[0].kind)
        assertEquals(3, m.events.size)
        assertTrue(Events.early(m, java.time.LocalDate.parse("2026-12-24")))
        assertTrue(Events.closed(m, java.time.LocalDate.parse("2026-12-25")))
        assertFalse(Events.closed(m, java.time.LocalDate.parse("2026-12-26")))
        assertFalse(Events.closed(Events.parse(JSONObject("{}")), java.time.LocalDate.parse("2026-12-25")))
    }
}

class IncomeTest {
    @Test fun readsTheIncomeReport() {
        val r = Income.parse(JSONObject("""{"total":120.5,"yieldOnValue":1.2,"drip":false,"reminders":true,"rows":[{"symbol":"KO","qty":10,"dps":2,"yieldPct":3.1,"income":20,"nextEx":null,"safety":{"score":80,"label":"Safe"}},{"symbol":"TSLA","qty":1,"dps":null,"income":0}],"monthly":[{"month":"Jan 2027","income":5,"items":[{"symbol":"KO"}]}],"calendar":[],"calendarNote":"Upcoming ex-dividend dates need market data (Alpaca), which is not set up on this server.","source":"Alpaca","note":null}"""))
        assertEquals(1, r.paying); assertNull(r.rows[0].nextEx); assertEquals(80, r.rows[0].safety?.score)
        assertEquals("Upcoming dates are not available right now.", r.calendarNote)
        assertEquals("Source of payments: Alpaca.", r.note)
        assertEquals("KO", r.monthly[0].from); assertEquals("3.10%", Income.yld(3.1)); assertEquals("Jan 8", Income.day("2027-01-08"))
    }
}

class TaxTest {
    @Test fun readsTheTaxReport() {
        val r = Tax.parse(JSONObject("""{"shortTerm":100,"longTerm":-20,"washSaleDisallowed":5,"net":80,"estimatedTax":19.2,"carryforward":0,"bracket":0.24,"ltRate":0.15,"stateRate":0.05,"ira":{"name":"Roth IRA","note":"No tax on gains."},"harvest":[],"rows":[{"symbol":"AMD","qty":2,"acquired":"2026-01-02T15:00:00Z","sold":"2026-03-04","proceeds":10,"cost":8,"gain":2,"longTerm":false,"washSale":true}]}"""),
            JSONObject("""{"quarters":[{"q":1,"due":"2026-04-15","estimatedTax":4.8}]}"""))
        assertEquals("This account is marked as a Roth IRA. No tax on gains.", r.ira)
        assertTrue(r.sales[0].wash); assertEquals("Mar 4, 2026", Tax.date(r.sales[0].sold))
        assertEquals(1, r.quarters.size); assertEquals("24%", Tax.rate(r.bracket)); assertEquals("5.0%", Tax.rate(r.stateRate, 1))
        assertNull(Tax.parse(JSONObject("{}"), null).ira)
    }
}

class HoldingsTest {
    private val list = listOf(
        Position("AAPL", 10.0, 150.0, 200.0, 2000.0, 500.0, 20.0),
        Position("TSLA", 5.0, 300.0, 200.0, 1000.0, -500.0, -10.0),
        Position("SPY", -2.0, 500.0, 450.0, -900.0, 100.0, null),
        Position("ZERO", 0.0, 1.0, 1.0, 0.0, 0.0, null),
    )

    @Test fun livePricesMoveValueAndGain() {
        val rows = Holdings.rows(list, mapOf("AAPL" to Tick("AAPL", 210.0, null, null, 0L)))
        assertEquals(3, rows.size)
        val aapl = rows.first { it.symbol == "AAPL" }
        assertEquals(2100.0, aapl.value, 1e-9); assertEquals(600.0, aapl.pnl!!, 1e-9); assertEquals(40.0, aapl.pnlPct!!, 1e-9)
        val spy = rows.first { it.symbol == "SPY" }
        assertTrue(spy.short); assertEquals(100.0, spy.pnl!!, 1e-9)
        assertEquals(100.0, rows.sumOf { it.weight }, 1e-6)
    }

    @Test fun sortFilterTotalsAndClose() {
        val rows = Holdings.rows(list)
        assertEquals(listOf("AAPL", "TSLA", "SPY"), Holdings.arrange(rows, Holdings.Sort.Value, Holdings.Filter.All).map { it.symbol })
        assertEquals(listOf("AAPL", "SPY"), Holdings.arrange(rows, Holdings.Sort.Gain, Holdings.Filter.Winners).map { it.symbol })
        assertEquals(listOf("TSLA"), Holdings.arrange(rows, Holdings.Sort.Name, Holdings.Filter.Losers).map { it.symbol })
        val t = Holdings.totals(rows, 500.0, 2600.0)
        assertEquals(100.0, t.pnl, 1e-9); assertEquals(10.0, t.day!!, 1e-9)
        assertEquals(2.5, Holdings.closeQty(10.0, 25), 1e-9); assertEquals(5.0, Holdings.closeQty(-5.0, 100), 1e-9); assertEquals(0.33, Holdings.closeQty(1.0, 33), 1e-9); assertEquals(0.333333, Holdings.closeQty(1.0 / 3, 100) - 0.0000003333, 1e-6)
        val buyBack = Holdings.closeOrder("paper", rows.first { it.symbol == "SPY" }, 50)
        assertEquals("buy", buyBack.getString("side")); assertEquals(1.0, buyBack.getDouble("qty"), 1e-9); assertEquals("market", buyBack.getString("type"))
        assertEquals("sell", Holdings.closeOrder("paper", rows.first(), 100).getString("side"))
        assertEquals(50.0, rows.first { it.symbol == "TSLA" }.breakEven!!, 1e-9)
    }
}

class CrashesTest {
    @Test fun reportKeepsOnlyTheCodePath() {
        val e = RuntimeException("wrapper", IllegalStateException("chart has no points"))
        val r = Crashes.reportOf(e, "Asset", "4.17.1", "Android 16 · Pixel")
        assertEquals("android", r.getString("source"))
        assertEquals("IllegalStateException: chart has no points", r.getString("message"))
        assertTrue(r.getBoolean("fatal"))
        assertEquals("Asset", r.getString("where"))
        assertTrue(r.getString("stack").lines().size <= 12)
    }

    @Test fun parsesTheOwnersList() {
        val o = org.json.JSONObject("""{"errors":[{"source":"android","message":"Boom","count":3,"users":2,"at":0,"fatal":true}]}""")
        val g = Crashes.parse(o).single()
        assertEquals(3, g.count); assertTrue(g.fatal)
        assertEquals("just now", Crashes.ago(1000, 30_000)); assertEquals("2 h ago", Crashes.ago(0, 2 * 3600_000L)); assertEquals("3 d ago", Crashes.ago(0, 3 * 86_400_000L))
    }
}

class GuideTest {
    @Test fun practicePurchaseIsAlwaysPaper() {
        val o = Guide.order("SPY", 500)
        assertEquals("paper", o.getString("account")); assertEquals("buy", o.getString("side")); assertEquals("market", o.getString("type")); assertEquals(500, o.getInt("notional"))
        assertTrue(Guide.shouldOpen(false, 0)); assertFalse(Guide.shouldOpen(true, 0)); assertFalse(Guide.shouldOpen(false, 2))
        assertEquals(3, Guide.next("grow").size); assertEquals("/app#/learn", Guide.next("unknown").first().path)
        assertEquals(Screen.Guide, Native.screenFor("/app#/start")); assertEquals(Screen.Learn, Native.screenFor("/app#/learn"))
    }

    @Test fun lessonsAndDictionary() {
        val l = Lessons.parse(org.json.JSONObject("""{"lessons":[{"id":"basics","title":"Investing basics","minutes":3,"body":["a"],"quiz":[{"q":"Q?","a":["x","y"]},{"q":"R?","a":["z"]}],"done":false}]}""")).single()
        assertEquals(2, l.quiz.size); assertEquals(listOf("x", "y"), l.quiz[0].answers)
        assertEquals("[1,-1]", Lessons.answers(mapOf(0 to 1), 2).getJSONArray("answers").toString())
        assertTrue(Glossary.TERMS.size > 50)
        assertEquals("sharpe", Glossary.search("sharpe").first().first)
        assertEquals("CAGR", Glossary.title("cagr")); assertEquals("Max drawdown", Glossary.title("max drawdown"))
    }
}

class PicksTest {
    private val json = org.json.JSONObject("""{"day":"2026-12-24","placedToday":false,"dataEnabled":true,
        "settings":{"enabled":true,"mode":"approve","account":"paper","live":false,"budget":500},
        "record":{"days":3,"picks":9,"hitRate":56,"losses":4,"avg":0.2,"worst":-1.5,"best":2.0,"note":""},
        "evidence":{"confidenceText":"How sure: medium.","notAdvice":"Information, not advice."},
        "picks":[{"rank":1,"symbol":"NVDA","score":0.8,"ret":null,"reasons":["a","b"],"sources":[{"title":"T","url":"https://x.test"}]}],
        "history":[{"day":"2026-12-23","symbol":"MSFT","rank":1,"ret":1.2}]}""")

    @Test fun parsesAndApprovesOnlyOnPractice() {
        val d = Picks.parse(json)
        assertEquals("NVDA", d.picks.single().symbol); assertEquals(2, d.picks.single().reasons.size); assertNull(d.picks.single().ret)
        assertEquals(56.0, d.record.hitRate!!, 1e-9); assertEquals("Information, not advice.", d.notAdvice)
        assertTrue(d.canApprove)
        val live = Picks.parse(org.json.JSONObject(json.toString()).put("settings", org.json.JSONObject().put("enabled", true).put("mode", "approve").put("account", "alpaca-live").put("live", true)))
        assertFalse(live.canApprove)
        assertFalse(Picks.parse(org.json.JSONObject(json.toString()).put("placedToday", true)).canApprove)
    }

    @Test fun turningOnFromTheAppKeepsRealMoneyOff() {
        val s = Picks.settings(org.json.JSONObject().put("enabled", false).put("account", "alpaca").put("live", true).put("password", "x").put("budget", 900), true)
        assertTrue(s.getBoolean("enabled")); assertEquals("paper", s.getString("account")); assertFalse(s.getBoolean("live")); assertFalse(s.has("password"))
        assertEquals(900, s.getInt("budget")); assertEquals("approve", s.getString("mode"))
        assertEquals(Screen.AiPicks, Native.screenFor("/app#/newspicks"))
    }
}

class BriefTest {
    @Test fun readsTheWeekAndToday() {
        val p = Brief.page(org.json.JSONObject("""{"thisWeek":"2026-12-21","email":true,"latest":{"week":"2026-12-21","headline":"H","paragraphs":["a","b"],"watch":["w"],"byAi":true,"data":{"netWorth":100,"netWorthChange":-5,"moneyIn":1,"moneyOut":2}},"past":[{"week":"2026-12-14","headline":"Old"}]}"""))
        assertEquals("H", p.latest!!.headline); assertEquals(-5.0, p.latest!!.change!!, 1e-9); assertTrue(p.email); assertEquals("2026-12-14" to "Old", p.past.single())
        assertNull(Brief.week(org.json.JSONObject()))
        assertEquals("Week of December 21, 2026", Brief.weekOf("2026-12-21"))
        val t = Brief.today(org.json.JSONObject("""{"empty":false,"lines":["x"],"rows":[{"symbol":"SPY","held":true,"weightPct":40,"price":600,"changePct":null,"sector":""}],"earnings":[{"symbol":"NVDA","date":"2027-01-08","when":"after close"}],"headlines":[]}"""))
        assertNull(t.rows.single().change); assertEquals("NVDA · Jan 8 (after close)", t.earnings.single())
        assertTrue(Brief.isOff(ApiException("Weekly money brief is switched off in Settings → Add-ons", 403))); assertFalse(Brief.isOff(ApiException("Admin only", 403)))
        assertEquals(Screen.Brief, Native.screenFor("/app#/brief"))
    }
}

class BotsTest {
    @Test fun approvalsAndBots() {
        val p = Bots.agent(org.json.JSONObject("""{"boundaries":{"paused":true},"effective":{"paper":"approve","alpaca":"off"},
            "orders":[{"id":7,"agent":"Claude","account":"paper","symbol":"MSFT","side":"buy","notional":250,"type":"market","status":"pending"},
                      {"id":8,"agent":"","account":"alpaca","symbol":"AAPL","side":"sell","qty":3,"type":"limit","limit_price":190.5,"status":"pending"},
                      {"id":6,"account":"paper","symbol":"TSLA","side":"sell","qty":2,"type":"market","status":"rejected"}]}"""))
        assertTrue(p.paused); assertEquals(2, p.pending.size); assertEquals(1, p.decided.size)
        assertEquals("Buy \$250.00 of MSFT at the market price", p.pending[0].describe())
        assertEquals("Sell 3 AAPL at \$190.50 or better", p.pending[1].describe())
        assertTrue(p.pending[1].live); assertFalse(p.pending[0].live); assertEquals("AI agent", p.pending[1].agent)
        assertEquals("Ask me first", Bots.mode(p.modes["paper"])); assertEquals("Off", Bots.mode("off"))
        val b = Bots.bots(org.json.JSONObject("""{"bots":[{"id":3,"name":"W","kind":"dca","account":"paper","symbol":"SPY","active":1,"every_min":10080,"last_run":0}]}""")).single()
        assertTrue(b.active); assertNull(b.lastRun); assertEquals("daily", Bots.every(b.everyMin)); assertEquals("every 30 min", Bots.every(30))
        assertEquals(Screen.Bots, Native.screenFor("/app#/bots"))
    }
}

class InviteTest {
    @Test fun offerNamesOnlyWhatAdminGives() {
        val full = Invite.parse(org.json.JSONObject("""{"link":"https://x/?ref=ab","invited":4,"paying":2,"credit":20,"reward":10,"friendDays":30,
            "milestones":[{"at":3,"bonus":25},{"at":10,"bonus":100}],"next":{"at":3,"bonus":25}}"""))
        assertEquals("Give your friends 30 days free. Get \$10 for each one who subscribes.", Invite.headline(full))
        assertTrue(Invite.body(full).contains("30-day free trial") && Invite.body(full).contains("taken off your next bill"))
        assertEquals(2f / 3f, Invite.progress(full), 0.001f)
        assertEquals("Backtest and automate your trading ideas with Brightolio: https://x/?ref=ab", Invite.message(full.link))
        val none = Invite.parse(org.json.JSONObject("""{"link":"https://x/?ref=ab","invited":0,"paying":0,"credit":0,"reward":0,"friendDays":0,"milestones":[],"next":null}"""))
        assertEquals("Share Brightolio with your friends.", Invite.headline(none))
        assertEquals("Share your link.", Invite.body(none))
        assertFalse(Invite.headline(none).contains("$")); assertEquals(1f, Invite.progress(none))
        assertEquals(Screen.Invite, Native.screenFor("/app#/referrals"))
    }
}

class LoadedCacheTest {
    @Test fun keepsTheLastAnswersAndForgetsOnSignOut() {
        LoadedCache.clear()
        LoadedCache.put("account:paper", "A"); LoadedCache.put("orders:paper", listOf(1))
        assertEquals("A", LoadedCache.get("account:paper")); assertEquals(listOf(1), LoadedCache.get("orders:paper"))
        LoadedCache.put("account:paper", null); assertNull(LoadedCache.get("account:paper"))
        repeat(100) { LoadedCache.put("k$it", it) }
        assertEquals(80, LoadedCache.size()); assertNull(LoadedCache.get("k0")); assertEquals(99, LoadedCache.get("k99"))
        LoadedCache.put("x", 1); Api.forget(); assertEquals(0, LoadedCache.size())
    }
}

class AdminTest {
    @Test fun usersSearchLabelsAndTheQuestion() {
        val sum = JSONObject("""{"funnel":{"mrr":1240,"arr":14880,"revenue30":1310,"conversion":4.2,"signups":312,"paying":13},"pendingTransfers":[],
            "users":[{"id":4,"email":"dana@example.com","nickname":"QuietOtter","plan":"pro","role":"user","totp_enabled":1,"google":1,"created_at":1},
                     {"id":2,"email":"zx81@mail.example","nickname":"BoldLynx","plan":"free","role":"admin","totp_enabled":0,"google":0,"created_at":1}]}""")
        val o = Admin.overview(sum, org.json.JSONArray("""[{"status":"open"},{"status":"closed"}]"""))
        assertEquals(1240.0, o.mrr, 0.0); assertEquals(2, o.users); assertEquals(1, o.openSupport); assertEquals("Paying" to 13, o.funnel.last())
        val users = Admin.users(sum); assertTrue(users[0].twoFactor && users[0].google); assertEquals("Pro", Admin.planName(users[0].plan))
        val c = Admin.check(JSONObject("""{"about":"Hints.","stats":[["Real people",1]],"filters":[["","All"],["bot","Bot"]],
            "rows":[{"id":4,"label":"real","labelText":"Real person","made":"Android app","why":[]},{"id":2,"label":"bot","labelText":"Bot","made":"Website","why":["Never again"]}],"safety":[]}"""))
        assertEquals("Real people" to "1", c.stats.single()); assertEquals(2, c.filters.size)
        assertEquals(listOf(2L), Admin.filter(users, c.rows, "", "bot").map { it.id })
        assertEquals(listOf(4L), Admin.filter(users, c.rows, "android", "").map { it.id })
        assertEquals(listOf(4L), Admin.filter(users, c.rows, "otter real", "").map { it.id })
        assertEquals(listOf(2L), Admin.filter(users, c.rows, "admin", "").map { it.id })
        assertEquals(2, Admin.filter(users, c.rows, "  ", "").size)
        val q = AdminAsk.questionOf(ApiException("Answer your security question first.", 403, JSONObject("""{"adminQuestion":{"title":"Open Admin","question":"Your first pet?","ok":"Continue"}}""")))
        assertEquals("Your first pet?", q?.question); assertEquals("Open Admin", q?.title)
        assertNull(AdminAsk.questionOf(ApiException("Forbidden", 403))); assertNull(AdminAsk.questionOf(ApiException("x", 400, JSONObject("""{"adminQuestion":{}}"""))))
        assertEquals(Screen.AdminUsers, Native.screenFor("/app#/admin-users")); assertEquals(Screen.Admin, Admin.screenOf("admin"))
        assertEquals(40, Admin.GROUPS.sumOf { it.pages.size })
    }
}

class BetaTest {
    @Test fun showsWhatTheServerSendsAndNothingWhenOff() {
        val on = Beta.parse(JSONObject("""{"email":"a@b.c","beta":{"label":"Beta","text":"Brightolio is in beta."}}"""))
        assertEquals(Beta.Notice("Beta", "Brightolio is in beta."), on)
        assertNull(Beta.parse(JSONObject("""{"beta":null}"""))); assertNull(Beta.parse(JSONObject("{}"))); assertNull(Beta.parse(null))
        assertNull(Beta.parse(JSONObject("""{"beta":{"label":"Beta","text":"  "}}""")))
        assertEquals("Beta", Beta.parse(JSONObject("""{"beta":{"text":"x"}}"""))?.label)
        val n = on!!
        assertFalse(Beta.closed(n, null)); assertTrue(Beta.closed(n, Beta.key(n)))
        assertFalse(Beta.closed(Beta.Notice("Beta", "A new text."), Beta.key(n)))
    }
}

class TopBarTest {
    private fun acct(id: String) = JSONObject().put("id", id).put("connected", true)
    @Test fun scopesFollowTheWebsite() {
        assertEquals(listOf("view"), TopBar.scopes(listOf(acct("paper")), null).map { it.key })
        val g = JSONArray("""[{"id":3,"name":"Retirement","accounts":["alpaca","alpaca2"]}]""")
        val s = TopBar.scopes(listOf(acct("paper"), acct("alpaca"), acct("alpaca2")), g)
        assertEquals(listOf("view", "all", "g:3"), s.map { it.key })
        assertTrue(s[1].sub.contains("2 Alpaca accounts")); assertEquals("group · 2 accounts", s[2].sub)
    }
    @Test fun figureFromCombined() {
        val d = JSONObject("""{"live":true,"group":{"name":"Retirement"},"totals":{"equity":1000.5,"dayPl":-12,"dayPlPct":-1.2},"accounts":[{"counted":true},{"counted":false}]}""")
        assertEquals(TopBar.Figure("Retirement", 1000.5, -12.0, -1.2, true, 1), TopBar.figure("g:3", d))
        assertEquals("All accounts", TopBar.figure("all", d)?.label)
        assertNull(TopBar.figure("all", JSONObject("{}"))); assertNull(TopBar.figure("all", null))
    }
    @Test fun ownerView() {
        val v = TopBar.views(JSONObject("""{"plans":{"free":{"name":"Free"},"pro":{"name":"Pro"}}}"""))
        assertEquals(listOf("", "plan:free", "plan:pro", "mode:software", "mode:adviser"), v.map { it.key })
        assertEquals("View as Pro", v[2].title)
        assertEquals("", TopBar.current(JSONObject("""{"previewPlan":null,"previewAdviser":null}""")))
        assertEquals("plan:pro", TopBar.current(JSONObject("""{"previewPlan":"pro"}""")))
        assertEquals("mode:adviser", TopBar.current(JSONObject("""{"previewAdviser":true}""")))
        assertEquals("mode:software", TopBar.current(JSONObject("""{"previewAdviser":false}""")))
        assertEquals("Owner view: previewing the Pro plan", TopBar.label(JSONObject("""{"previewPlan":"pro"}""")))
        // Back to the owner view: no password. A preview: confirmed, with the password twice, as the website sends.
        assertEquals("""{"plan":null}""", TopBar.body("", "x").toString())
        val b = TopBar.body("mode:adviser", "pw")
        assertEquals(true, b.getBoolean("adviser")); assertTrue(b.getBoolean("confirmed")); assertEquals("pw", b.getString("password")); assertEquals("pw", b.getString("confirm"))
        assertEquals("pro", TopBar.body("plan:pro", "").getString("plan"))
    }
}

class AccountsTest {
    @Test fun parsesTheCombinedView() {
        val d = JSONObject("""{"live":false,"totals":{"count":1,"equity":100,"dayPl":1,"dayPlPct":1,"unrealized":5,"cash":20,"buyingPower":40,
            "positions":[{"symbol":"SPY","qty":2,"value":80,"weight":80,"pnl":5,"pnlPct":6.6,"accounts":["alpaca"]}]},
            "groups":[{"id":3,"name":"Kids","accounts":["alpaca:2"]}],"history":{"baseValue":90,"points":[{"t":1,"equity":90},{"t":2,"equity":null},{"t":3,"equity":100}]},
            "accounts":[{"id":"alpaca","label":"Main","counted":true,"equity":100,"share":100,"positions":1},
                        {"id":"alpaca:2","label":"Old","counted":false,"why":"Paper account (not added to real money)","number":null,"positions":null},
                        {"id":"alpaca:3","label":"Omni","counted":false,"why":"Master (omnibus) account: its value is the sum of its sub accounts."}]}""")
        val v = Accounts.parse(d)
        assertEquals(1, v.totals.count); assertEquals(100.0, v.totals.equity!!, 0.0)
        assertEquals(listOf(90.0, 100.0), v.points); assertEquals(90.0, v.base!!, 0.0)
        assertEquals(Accounts.Group("3", "Kids", listOf("alpaca:2")), v.groups.single())
        assertEquals(1, v.holdings.single().accounts)
        assertNull(v.accounts[1].number); assertNull(v.accounts[1].positions)
        assertEquals(listOf("Counted", "Not added", "Master · not added"), v.accounts.map { Accounts.status(it) })
        assertEquals("Duplicate · not added", Accounts.status(v.accounts[1].copy(why = "the same Alpaca account")))
        assertFalse(Accounts.removable("alpaca")); assertTrue(Accounts.removable("alpaca:2"))
        assertEquals("""{"name":"Kids","accounts":["alpaca:2"]}""", Accounts.groupBody(" Kids ", listOf("alpaca:2")).toString())
    }
}

class ResearchTest {
    private val sc = Plain.screen(JSONObject("""{"year":"2025","sectors":["Tech","Banks"],
        "criteria":[{"id":"marketCap","name":"Size","unit":"${'$'}B","scale":1e9,"about":"a"},{"id":"pe","name":"P/E","unit":"x","about":"b"}],
        "rows":[{"symbol":"BIG","sector":"Tech","marketCap":3.0e12,"pe":40},{"symbol":"BANK","sector":"Banks","marketCap":5.0e11,"pe":11},{"symbol":"NOPE","sector":"Tech","marketCap":1e9,"pe":null}]}"""))
    @Test fun screensAsTheServerDoes() {
        assertEquals(3, Plain.apply(sc, emptyMap(), null).size)
        assertEquals(listOf("BIG", "BANK"), Plain.apply(sc, mapOf("marketCap" to (200.0 to null)), null).map { it.symbol }) // billions, as shown
        assertEquals(listOf("BANK"), Plain.apply(sc, mapOf("pe" to (0.0 to 15.0)), null).map { it.symbol }) // a missing number never passes a filter
        assertEquals(listOf("BIG", "NOPE"), Plain.apply(sc, emptyMap(), "Tech").map { it.symbol })
        val (f, sector) = Plain.asked(JSONObject("""{"filters":{"pe":[null,20],"marketCap":[100,null]},"sector":"Tech"}"""))
        assertEquals(null to 20.0, f["pe"]); assertEquals(100.0 to null, f["marketCap"]); assertEquals("Tech", sector)
    }
    @Test fun filingNewsAndCost() {
        val withAi = Plain.filing(JSONObject("""{"company":"X","form":"10-K","filed":"2026-02-01","period":"2025-12-31","url":"https://sec.gov/x","summary":{"plain":"P","business":"B","risks":["r1"],"numbers":[],"watch":["w"]}}"""))
        assertEquals("P", withAi.plain); assertEquals(listOf("r1"), withAi.risks); assertTrue(withAi.excerpts.isEmpty())
        val noAi = Plain.filing(JSONObject("""{"company":"X","summary":null,"note":"AI summaries are off","excerpts":{"business":"Makes things","riskFactors":"","mdna":"Grew"}}"""))
        assertNull(noAi.plain); assertEquals(listOf("The business" to "Makes things…", "Management's discussion" to "Grew…"), noAi.excerpts)
        assertEquals("No recent news found.", Plain.news(JSONObject("""{"items":[]}""")).message)
        assertEquals(listOf("a" to listOf(1, 2)), Plain.news(JSONObject("""{"items":[{"n":1,"headline":"h"}],"summary":{"points":[{"text":"a","refs":[1,2]}]}}""")).points)
        assertEquals("AI summary: costs 2 credits · you have 1,400", Plain.costText(2, 1400.0)); assertEquals("", Plain.costText(0, 5.0))
        assertTrue(Plain.safe("https://sec.gov")); assertFalse(Plain.safe("javascript:alert(1)"))
    }
}

class AnalyzeTest {
    @Test fun aCompany() {
        val r = Analyze.parse("X", JSONObject("""{"profile":{"company":{"name":"X Corp","industry":"Software"},"ratios":{"pe":20.04,"marketCap":2.5e11,"capClass":{"name":"Large cap","about":"big"}},
            "fundamentals":{"netIncome":10,"equity":40,"revenueGrowth":-3.25}},"technical":{"price":10,"change1y":5,"trend":"Up","notes":["n1"]},"earnings":{"available":false,"note":"No data"}}"""))
        assertEquals("X Corp", r.name); assertEquals("Software · Large cap", r.about); assertFalse(r.isFund)
        val f = r.fundamentals.associate { it.label to it.value }
        assertEquals("20", f["P/E (price / earnings)"]); assertEquals("25%", f["Return on equity"]); assertEquals("-3.3%", f["Revenue growth"]); assertEquals("\$250B", f["Market value"])
        assertEquals("-", f["P/B (price / book)"]); assertEquals(listOf("n1"), r.notes)
        assertFalse(r.earnings.available); assertEquals("No data", r.earnings.note)
    }
    @Test fun aFundAndEarnings() {
        val r = Analyze.parse("VOO", JSONObject("""{"profile":{"name":"Vanguard S&P 500","etf":{"expenseRatio":0.03,"index":"S&P 500"}},"technical":null,
            "earnings":{"available":true,"next":{"date":"2027-01-29","epsEstimate":2.35,"revenueEstimate":1.24e11},"history":[{"quarter":4,"year":2026,"estimate":1.6,"eps":1.5},{"period":"Q3","estimate":1,"eps":1}]}}"""))
        assertTrue(r.isFund); assertNull(r.technical)
        assertEquals(Analyze.Line("Yearly cost", "0.03%", "\$3 a year per \$10,000"), r.fundamentals[0]); assertEquals("S&P 500", r.fundamentals[1].value)
        assertEquals("Next report: 2027-01-29 · analysts expect EPS \$2.35 and revenue \$124B", r.earnings.next)
        assertEquals(listOf("Q4 2026" to "Missed", "Q3" to "In line"), r.earnings.history.map { it.period to it.result })
    }
}

class AdminPagesTest {
    @Test fun openMessagesOnly() {
        val m = AdminPages.open(JSONArray("""[{"id":3,"status":"open","name":"A","email":"a@x.co","subject":"Hi","body":"B","at":5},{"id":2,"status":"closed","email":"b@x.co","body":"C"}]"""))
        assertEquals(listOf(3L), m.map { it.id }); assertEquals("Hi", m[0].subject)
    }
    @Test fun adminLists() {
        val a = AdminPages.admins(JSONObject("""{"builtIn":["o@x.co"],"fromEnv":["o@x.co","e@x.co"],"added":["n@x.co"],"phones":{"builtIn":["+1•••1234"],"added":["+18455551234"]}}"""))
        assertEquals(listOf("o@x.co" to "Owner", "e@x.co" to "ADMIN_EMAIL", "n@x.co" to null), a.emails.map { it.value to it.builtIn })
        assertEquals(listOf("Owner", null), a.phones.map { it.builtIn }); assertEquals("phone", a.phones[1].kind)
        assertTrue(AdminPages.validEmail(" a@b.co ")); assertFalse(AdminPages.validEmail("a@b"))
    }
}

class AdminMoneyTest {
    @Test fun readsTheSummary() {
        val m = AdminMoney.parse(JSONObject("""{"mrr":100,"byKind":[{"kind":"performance_fee","status":"due","total":5},{"kind":"performance_fee","status":"due","total":2.5},{"kind":"subscription","status":"due","total":9}],
            "feesDue":[{"id":1,"email":"a@x.co","amount":7.5,"memo":null}],"pendingTransfers":[],"payments":[{"name":"Card","via":"H","cost":"1%","on500":5,"enabled":true}],"depositFee":{"percent":1.5,"fixed":0.3,"collected":2}}"""),
            JSONObject("""{"stats":{"depositFees":2,"commissions":0,"referredSignups":3,"referredPaying":1},"leaders":[{"email":"r@x.co","invited":3,"paying":1}]}"""))
        assertEquals(7.5, m.feesDue, 1e-9); assertEquals(0.0, m.feesCollected, 1e-9)
        assertEquals("", m.due[0].memo); assertEquals("1.5% + \$0.30", m.serviceFee)
        assertEquals("3", m.stats.toMap()["Signups from referrals"]); assertEquals(1, m.leaders[0].paying)
        assertTrue(AdminMoney.parse(JSONObject("{}"), null).stats.isEmpty())
    }
}

class ResetTest {
    private val base = "https://app.brightolio.com"
    @Test fun readsOnlyOurResetLinks() {
        assertEquals("abcDEF0123456789_-xy", Reset.token("$base/app#/reset?token=abcDEF0123456789_-xy", base))
        assertEquals("abcDEF0123456789xy", Reset.token("$base/app/#/reset?x=1&token=abcDEF0123456789xy", base))
        assertNull(Reset.token("https://evil.example/app#/reset?token=abcDEF0123456789xy", base))
        assertNull(Reset.token("http://app.brightolio.com/app#/reset?token=abcDEF0123456789xy", base))
        assertNull(Reset.token("$base/app#/dashboard?token=abcDEF0123456789xy", base))
        assertNull(Reset.token("$base/app#/reset?token=short", base))
        assertNull(Reset.token("$base/app#/reset?token=bad%20token%3Cscript%3E00", base))
    }
    @Test fun passwordRuleAndNotes() {
        assertTrue(Reset.strong("Abcdefghi1")); assertFalse(Reset.strong("abcdefghi1")); assertFalse(Reset.strong("Abcdefgh1"))
        assertTrue(Reset.sentNote("a@b.co", JSONObject()).contains("a@b.co"))
        assertTrue(Reset.sentNote("a@b.co", JSONObject().put("unavailable", true)).startsWith("Password emails are not working"))
    }
}

class CommsTest {
    @Test fun numbersLikeTheWebsite() {
        assertEquals("+18455551234", Comms.toE164("845 555 1234")); assertEquals("+18455551234", Comms.toE164("1 (845) 555-1234"))
        assertEquals("+447700900123", Comms.toE164("+44 7700 900123")); assertNull(Comms.toE164("555 1234")); assertNull(Comms.toE164("845-555-12a4"))
        assertEquals("••••1234", Comms.mask("+18455551234"))
    }
    @Test fun eventsKeptInMemoryOnce() {
        val msgs = mutableListOf<Comms.Msg>()
        val ev = Comms.event(listOf("event: sms.received", "data: {\"id\":7,\"peer\":\"+18455551234\",\"text\":\"Hi\",\"at\":5}"))!!
        assertEquals("sms.received", ev.first)
        Comms.apply(msgs, ev.first, ev.second); Comms.apply(msgs, ev.first, ev.second)
        assertEquals(1, msgs.size)
        msgs.add(Comms.Msg("+18455551234", "out", "Yo", 9, 8, "queued"))
        Comms.apply(msgs, "sms.status", JSONObject("""{"id":8,"status":"delivered"}"""))
        assertEquals("delivered", msgs[1].status)
        assertEquals(listOf("+18455551234"), Comms.threads(msgs).map { it.peer }); assertEquals("Yo", Comms.threads(msgs)[0].last.text)
        assertNull(Comms.event(listOf(": keep-alive")))
    }
    @Test fun callHistory() {
        val c = Comms.calls(JSONObject("""{"calls":[{"id":1,"direction":"in","peerLast4":"2231","status":"missed","startedAt":1,"seen":0},{"id":2,"direction":"out","peerLast4":"","status":"completed","durationS":75,"seen":1}]}"""))
        assertEquals("Missed · ••••2231", Comms.callLine(c[0])); assertEquals("Outgoing · ••••???? · 1m 15s", Comms.callLine(c[1])); assertTrue(c[1].seen)
    }
}

class MarginRoomTest {
    @Test fun readsTheRoomAndAnOrder() {
        val d = MarginRoom.parse(JSONObject("""{"live":false,"estimated":true,"now":{"equity":100,"required":30,"room":70,"usedPct":30,"loan":0,"borrowed":false,"level":"ok"},
            "low":{"room":60,"at":5},"rules":[["What it is","Room."]],"order":{"symbol":"TQQQ","price":50,"value":500,"rate":0.9,"leveraged":true},"after":{"room":-380,"usedPct":999,"loan":400,"borrowed":true,"level":"over"}}"""))
        assertTrue(d.estimated); assertEquals(60.0, d.lowRoom, 1e-9); assertEquals(listOf("What it is" to "Room."), d.rules)
        assertTrue(d.order!!.leveraged); assertEquals("over", d.after!!.level)
        assertEquals("−\$380.00", MarginRoom.usd(-380.0))
        assertTrue(MarginRoom.summary(d.now).startsWith("You have not borrowed"))
        assertTrue(MarginRoom.summary(d.after!!).startsWith("Your equity is below"))
        assertEquals("/invest/margin/room?account=paper&symbol=TQQQ&side=sell&qty=2", MarginRoom.query("paper", "TQQQ", "sell", "2"))
    }
    @Test fun twoFactorRequired() {
        assertFalse(TwoStep.mustSetUp(JSONObject("""{"mfa":{"required":false}}""")))
        assertFalse(TwoStep.mustSetUp(JSONObject("""{"mfa":{"required":true,"done":true}}""")))
        assertTrue(TwoStep.mustSetUp(JSONObject("""{"mfa":{"required":true,"done":false,"mustSetUp":true}}""")))
        assertNull(TwoStep.notice(JSONObject("""{"mfa":{"required":true,"done":false,"mustSetUp":true}}""")))
        assertTrue(TwoStep.notice(JSONObject("""{"mfa":{"required":true,"done":false,"grace":true,"deadline":1767000000000}}"""))!!.startsWith("Your account needs two-factor sign-in by "))
        assertNull(TwoStep.notice(JSONObject("{}")))
    }
}

class PanelsTest {
    @Test fun readsPanelsAndLists() {
        val p = Panels.panels(JSONObject("""{"panels":[{"id":"a","name":"N","text":"t","alert":true,"list":"Dow 30","rule":["RSI (14) at most 35"],"sort":"Lowest first by: RSI (14)","how":[{"name":"RSI (14)","calc":"x"}],"spec":{}}]}"""))
        assertEquals(1, p.size); assertTrue(p[0].alert); assertEquals(listOf("RSI (14) at most 35"), p[0].rule); assertEquals("RSI (14)" to "x", p[0].how[0])
        val r = Panels.result(JSONObject("""{"cols":["price","change","dollars","relVol","rsi"],"matches":30,"looked":60,"noData":2,"at":0,"rows":[{"symbol":"A","at":{"price":10,"change":-1.5,"dollars":2500,"relVol":2,"rsi":31.6}}],"source":"synthetic","risk":null}"""))
        assertEquals("-1.50%", Panels.cell("change", r.rows[0].at["change"])); assertEquals("$2.5B", Panels.cell("dollars", 2500.0)); assertEquals("2.0×", Panels.cell("relVol", 2.0)); assertEquals("32", Panels.cell("rsi", 31.6))
        assertNull(r.risk)
        assertTrue(Panels.footer(r).startsWith("30 of 60 match, the first 1 shown; 2 without enough data. Prices from"))
        assertTrue(Panels.footer(r).endsWith("(sample prices, not real, daily bars)."))
    }
    @Test fun readsTheLookBack() {
        val l = Panels.look(JSONObject("""{"met":1200,"onDays":15,"days":251,"from":"2026-01-02","to":"2026-12-28","few":true,"source":"alpaca","ahead":[{"h":5,"rule":{"low":-4,"high":5.5,"mid":0.4,"avg":0.5,"up":54,"worst":-20,"best":30},"every":null}],"per":[{"symbol":"A","met":3,"of":250,"last":"2026-12-01"}],"limits":["x"]}"""))
        assertEquals("Stocks on this list met the rule 1,200 times on 15 of 251 trading days, from Jan 2, 2026 to Dec 28, 2026.", Panels.lookSummary(l))
        assertTrue(l.few); assertFalse(l.sample)
        assertEquals("After the rule: 8 in 10 between -4.0% and +5.5%, the middle one +0.4%; rose 54% of the time", Panels.aheadLine("After the rule", l.ahead[0].rule))
        assertEquals("All days: no results yet", Panels.aheadLine("All days", l.ahead[0].every))
    }
}

class ReplayTest {
    @Test fun practiceMathMatchesTheWebsite() {
        var s = Replay.Book()
        s = Replay.buy(s, 100.0, 0.5, 5); assertEquals(5000.0, s.cash, 1e-9); assertEquals(50.0, s.qty, 1e-9); assertEquals(100.0, s.avg, 1e-9)
        s = Replay.buy(s, 50.0, 1.0, 6); assertEquals(0.0, s.cash, 1e-9); assertEquals(150.0, s.qty, 1e-9); assertEquals(10000.0 / 150, s.avg, 1e-9)
        assertTrue(s === Replay.buy(s, 50.0, 1.0, 7))
        s = Replay.sell(s, 80.0, 8); assertEquals(12000.0, s.cash, 1e-9); assertEquals(2000.0, s.trades.last().pnl!!, 1e-9); assertEquals(0.0, s.qty, 1e-9)
        val bars = List(10) { Replay.Bar(it.toLong(), 0.0, 0.0, 0.0, 100.0 + it) }
        val r = Replay.score(s, bars, 5, 9); assertEquals(20.0, r.pct, 1e-9); assertEquals(3.81, r.hold, 1e-9); assertEquals(2, r.buys)
        assertTrue(Replay.verdict(r).startsWith("You did better"))
        assertEquals("You didn't buy. Staying out is a choice too.", Replay.verdict(Replay.score(Replay.Book(), bars, 5, 9)))
    }
    @Test fun pastDaySkipsTheWeekend() {
        assertEquals("2026-12-25", Replay.pastDay(java.time.LocalDate.parse("2026-12-28")))
        assertEquals("2026-12-28", Replay.pastDay(java.time.LocalDate.parse("2026-12-29")))
        assertEquals("/market-replay?symbol=BRK.B&day=2026-12-28", Replay.query("BRK.B", "2026-12-28"))
    }
}

class AccountWatchTest {
    @Test fun readsAndSends() {
        val v = AccountWatch.parse(JSONObject("""{"settings":{"on":false,"report":true,"accounts":["paper","gone"],"dropPct":10,"posPct":25.5,"lossPct":80},"accounts":[{"id":"paper","name":"Practice account"},{"id":"a","name":"A"}],"paid":false,"hasLossLimit":false}"""))
        assertEquals(listOf("paper"), AccountWatch.picked(v)); assertEquals("10", AccountWatch.show(10.0)); assertEquals("25.5", AccountWatch.show(v.settings.posPct)); assertFalse(v.paid)
        val one = AccountWatch.parse(JSONObject("""{"settings":{},"accounts":[{"id":"paper","name":"P"}]}"""))
        assertEquals(listOf("paper"), AccountWatch.picked(one)); assertEquals(10.0, one.settings.dropPct, 1e-9)
        val b = AccountWatch.body(true, false, " 5 ", "", "80", listOf("paper"))
        assertTrue(b.getBoolean("on")); assertEquals("5", b.getString("dropPct")); assertEquals("", b.getString("posPct")); assertEquals("paper", b.getJSONArray("accounts").getString(0))
    }
}

class EmailConfirmTest {
    @Test fun readsTheSwitch() {
        val x = EmailConfirm.parse(JSONObject("""{"on":true,"working":false,"missing":"Add an email key first.","waiting":3,"about":"a"}"""))
        assertTrue(x.on); assertFalse(x.working); assertEquals("Add an email key first.", x.missing); assertEquals(3, x.waiting); assertEquals("New members must confirm their email", x.name)
        assertNull(EmailConfirm.parse(JSONObject("""{"missing":null}""")).missing)
    }
}

class HeldTest {
    @Test fun dropsOnlyWhatTheAccountNoLongerHolds() {
        val d = JSONObject("""{"accounts":{"paper":{"held":{"AAPL":5,"MSFT":-2,"BTC/USD":0.5,"X":0}},"alpaca":{"error":true}},"every":3000}""")
        assertEquals(setOf("AAPL", "MSFT", "BTCUSD"), Held.parse(d, "paper"))
        assertNull(Held.parse(d, "alpaca")); assertNull(Held.parse(d, "schwab")); assertNull(Held.parse(JSONObject("{}"), "paper"))
        assertEquals(emptySet<String>(), Held.parse(JSONObject("""{"accounts":{"paper":{"held":{}}}}"""), "paper"))
        assertEquals(setOf("TSLA"), Held.gone(listOf("AAPL", "BTCUSD", "TSLA"), Held.parse(d, "paper")!!))
        assertEquals(emptySet<String>(), Held.gone(listOf("btc/usd"), setOf("BTCUSD")))
        assertEquals(3000L, Held.every(d)); assertEquals(2000L, Held.every(JSONObject("""{"every":100}"""))); assertEquals(4000L, Held.every(JSONObject("{}")))
        assertEquals(120_000L, Held.backoff(404)); assertEquals(60_000L, Held.backoff(429)); assertEquals(15_000L, Held.backoff(500))
    }
}

class ChartKindsTest {
    private fun bars(vararg c: Double) = c.mapIndexed { i, x -> Bar(i * 86_400_000L, x, x + 1, x - 1, x, 100.0 + i) }
    @Test fun mathMatchesTheWebsite() {
        val h = ChartKinds.heikin(bars(10.0, 12.0)); assertEquals(10.0, h[0].o, 1e-9); assertEquals(10.0, h[0].c, 1e-9); assertEquals(10.0, h[1].o, 1e-9); assertEquals(12.0, h[1].c, 1e-9)
        assertEquals(listOf(0.0, 0.0, -10.0, 0.0), ChartKinds.drawdown(listOf(10.0, 10.0, 9.0, 11.0)).map { Math.round(it * 1e6) / 1e6 })
        val r = ChartKinds.renko(bars(100.0, 103.0, 98.0), 2.0); assertEquals(listOf(true, false), r.map { it.c > it.o }); assertEquals(98.0, r[1].c, 1e-9)
        val lb = ChartKinds.lineBreak(bars(10.0, 11.0, 12.0, 11.5, 13.0, 9.0)); assertEquals(listOf(11.0, 12.0, 13.0, 9.0), lb.map { it.c })
        assertEquals(2.0, ChartKinds.boxSize(bars(100.0, 100.0, 100.0)), 1e-9)
        val v = ChartKinds.volatility(List(25) { 100.0 }); assertNull(v[19]); assertEquals(0.0, v[24]!!, 1e-9)
        assertEquals("+1.50%", ChartKinds.pct(1.5)); assertEquals("-", ChartKinds.pct(null))
        val p = ChartKinds.periods(List(400) { Bar(1735689600000L + it * 86_400_000L, 0.0, 0.0, 0.0, 100.0 + it, 0.0) })
        assertEquals(6, p.size); assertEquals("1 week", p[0].first); assertEquals((499.0 / 492.0 - 1) * 100, p[0].second!!, 1e-9)
    }
}

class SymLinksTest {
    @Test fun nextStepsForTheSameSymbol() {
        assertEquals("AAPL", SymLinks.clean("AAPL250117C00150000")); assertEquals("BTC/USD", SymLinks.clean(" btc/usd ")); assertEquals("", SymLinks.clean("not a symbol!"))
        assertEquals(listOf("Trade", "Option chain", "Analyze", "Chart types", "Orders and positions"), SymLinks.steps("chart", "KO").map { it.second })
        assertEquals(listOf("Chart", "Trade", "Chart types", "Orders and positions"), SymLinks.steps("options", "BTC/USD").map { it.second })
        assertTrue(SymLinks.steps("chart", "").isEmpty())
        assertEquals(Screen.Options(), Native.screenFor("/app#/options"))
    }
}

class LinkedTest {
    @Test fun twoOrdersAroundThePrice() {
        val l = Linked.fill(Linked.PLANS[0], 100.0, 4.0, listOf(Linked.Leg(), Linked.Leg()))
        assertEquals(listOf("sell", "sell"), l.map { it.side }); assertEquals("105", l[0].limit); assertEquals("97", l[1].stop); assertEquals("4", l[0].qty)
        assertNull(Linked.problem("NVDA", l)); assertEquals("Enter a symbol", Linked.problem(" ", l))
        assertEquals("Enter the shares of order 2", Linked.problem("NVDA", listOf(l[0], l[1].copy(qty = ""))))
        val b = Linked.body("nvda", false, l); assertEquals("NVDA", b.getString("symbol")); assertEquals("gtc", b.getString("time_in_force"))
        assertEquals(105.0, b.getJSONObject("a").getDouble("limit_price"), 1e-9); assertTrue(b.getJSONObject("a").isNull("stop_price")); assertEquals(97.0, b.getJSONObject("b").getDouble("stop_price"), 1e-9)
        assertEquals("Sell 4 at the market price once it reaches \$97.00", Linked.text(l[1]))
    }
}

class PlayPlansTest {
    @Test fun offUntilTheServerSaysOn() {
        assertFalse(PlayPlans.parse(null).on)
        assertFalse(PlayPlans.parse(JSONObject("""{"on":true,"products":[]}""")).on)
        val c = PlayPlans.parse(JSONObject("""{"on":true,"account":"a1","products":[{"id":"pro_month","plan":"pro","interval":"month","name":"Pro"},{"id":"Bad ID!"}]}"""))
        assertTrue(c.on); assertEquals(listOf("pro_month"), c.products.map { it.id }); assertEquals("a1", c.account)
    }
    @Test fun googlesPriceInWords() {
        assertEquals("Free for 7 days, then \$9.99 a month", PlayPlans.priceText(listOf(Triple(0L, "Free", "P7D"), Triple(9_990_000L, "\$9.99", "P1M")), "month"))
        assertEquals("\$99.00 a year", PlayPlans.priceText(listOf(Triple(99_000_000L, "\$99.00", "P1Y")), "year"))
        assertEquals("1 month", PlayPlans.span("P1M")); assertEquals("2 weeks", PlayPlans.span("P2W"))
    }
}

class ChartLayerTest {
    @Test fun averagePriceAndOpenOrders() {
        val l = ChartLayer.parse(JSONObject("""{"position":{"qty":40,"avgPrice":118.5},"orders":[{"side":"sell","qty":40,"type":"stop_limit","limitPrice":110,"stopPrice":111},{"side":"buy","qty":5,"type":"trailing_stop","trailPrice":130}]}"""))
        assertEquals(listOf("avg", "sell", "sell", "buy"), l.map { it.kind }); assertEquals(118.5, l[0].price, 1e-9)
        assertTrue(l[0].label.startsWith("Avg ")); assertTrue(l[1].label.startsWith("Sell 40 stop")); assertEquals(130.0, l[3].price, 1e-9)
        assertTrue(ChartLayer.parse(JSONObject("""{"position":null,"orders":[]}""")).isEmpty())
        val lv = listOf(ChartLevel(90.0, "a", androidx.compose.ui.graphics.Color.Red), ChartLevel(50.0, "far", androidx.compose.ui.graphics.Color.Red)); assertEquals(90.0 to 110.0, ChartMath.withLevels(95.0, 110.0, lv))
    }
}

class WalkTest {
    @Test fun matchesTheWebsitesWalkCore() {
        val q = Walk.Quote(100.00, 100.10)
        assertEquals(100.05, Walk.startOf("buy", q, "NVDA")!!, 1e-9); assertEquals(100.05, Walk.startOf("sell", q, "NVDA")!!, 1e-9)
        assertEquals(100.03, Walk.startOf("buy", Walk.Quote(100.00, 100.07), "X")!!, 1e-9); assertEquals(100.04, Walk.startOf("sell", Walk.Quote(100.00, 100.07), "X")!!, 1e-9)
        val (step, worst, secs) = Walk.suggest("buy", q, "NVDA")!!; assertEquals(0.01, step, 1e-9); assertEquals(100.10, worst, 1e-9); assertEquals(10, secs)
        val p = Walk.plan("buy", 0.01, 10, 100.10, "NVDA", q); assertEquals(5, p.steps); assertEquals(50, p.seconds)
        assertEquals("The worst price must be at or above the middle (100.05)", runCatching { Walk.plan("buy", 0.01, 10, 99.0, "NVDA", q) }.exceptionOrNull()?.message)
        assertTrue(runCatching { Walk.plan("buy", 0.01, 7, 100.1, "NVDA", q) }.exceptionOrNull()!!.message!!.startsWith("Pick how long"))
        assertTrue(runCatching { Walk.plan("buy", 0.01, 10, 110.0, "NVDA", q) }.exceptionOrNull()!!.message!!.startsWith("That is 995 steps"))
        assertTrue(runCatching { Walk.plan("buy", 0.01, 10, 100.1, "NVDA", null) }.exceptionOrNull()!!.message!!.startsWith("There is no live bid"))
        assertEquals("about 3 minutes", Walk.lasts(180)); assertEquals("50 seconds", Walk.lasts(50))
        val b = Walk.body("nvda", "buy", 10.0, p); assertEquals("NVDA", b.getString("symbol")); assertEquals(100.1, b.getDouble("worst"), 1e-9)
    }
}

class CondTest {
    @Test fun requestAndAnswers() {
        val b = Cond.body("aapl", "buy", "10", null, listOf(Cond.C("price", "", "above", "215"), Cond.C("indicator", "SPY", "below", "", "sma", "50"), Cond.C("time", at = "10:00")), "30")
        assertEquals("market", b.getJSONObject("order").getString("type")); assertFalse(b.getJSONObject("order").has("limit_price"))
        val c = b.getJSONArray("conds"); assertEquals("AAPL", c.getJSONObject(0).getString("symbol")); assertEquals(215.0, c.getJSONObject(0).getDouble("value"), 1e-9)
        assertFalse(c.getJSONObject(1).has("value")); assertEquals(50, c.getJSONObject(1).getInt("n")); assertEquals("10:00", c.getJSONObject(2).getString("at")); assertEquals(30, b.getInt("days"))
        assertEquals(150.0, Cond.body("NVDA", "sell", "5", "150", listOf(Cond.C()), "").getJSONObject("order").getDouble("limit_price"), 1e-9)
        val p = Cond.preview(JSONObject("""{"orderText":"Buy 10 AAPL at the market price","rows":[{"text":"AAPL is above $215.00","now":"AAPL $210.00","met":false}],"readyNow":false}"""))
        assertEquals(1, p.rows.size); assertFalse(p.rows[0].met)
        val i = Cond.items(JSONObject("""{"orders":[{"id":3,"orderText":"x","conds":["a","b"],"status":"waiting","note":null}]}""")); assertEquals(listOf("a", "b"), i[0].conds); assertEquals("", i[0].note)
        assertEquals("Waiting", Cond.status("waiting"))
    }
}

class HeldSyncTest {
    @Test fun holdingsReload() {
        val r = LiveParse.Reader()
        val evs = listOf("retry: 5000", "event: hello", "data: {}", "", ": ping", "", "event: changed", "data: {\"topic\":\"holdings\",\"at\":1}", "", "event: changed", "data: {\"topic\":\"watchlist\",\"at\":2}", "").mapNotNull { r.line(it) }
        assertEquals(listOf(false, true, false), evs.map { HeldSync.reloads(it) })
        assertTrue(HeldSync.due(0, 2000)); assertFalse(HeldSync.due(1000, 2000))
        assertTrue(Regex("^[a-z0-9]{6,16}$").matches(HeldSync.SCREEN))
    }
}

class ExecQTest {
    @Test fun parseAndWords() {
        val r = ExecQ.parse(JSONObject("""{"month":"2026-12","months":["2026-12"],"total":{"orders":2,"measured":1,"cost":-1.5,"bps":null,"ackMs":120,"fillMs":null},"byBroker":[{"name":"Alpaca","orders":2}],"orders":[{"at":1,"symbol":"AAPL","side":"buy","price":10,"expected":null,"why":"no usable price was recorded when it was sent","cents":null}]}"""))
        assertEquals(2, r.total.orders); assertEquals(-1.5, r.total.cost!!, 1e-9); assertNull(r.total.bps); assertNull(r.total.fillMs)
        assertEquals("Alpaca", r.groups[0].second[0].name); assertTrue(r.groups[1].second.isEmpty())
        assertNull(r.fills[0].expected); assertEquals("no usable price was recorded when it was sent", r.fills[0].from)
        assertEquals(" better", ExecQ.word(-1.0)); assertEquals(" worse", ExecQ.word(0.5)); assertEquals("Same", ExecQ.money(0.001)); assertEquals("0.93 bps worse", ExecQ.bps(0.93))
        assertEquals("420 ms", ExecQ.dur(420)); assertEquals("1.5 s", ExecQ.dur(1500)); assertEquals("2 min", ExecQ.dur(120_000)); assertEquals("-", ExecQ.dur(null))
        assertEquals("December 2026", ExecQ.month("2026-12"))
        assertEquals("/exec/quality?practice=1&month=2026-11", ExecQ.path("2026-11", true)); assertEquals("/exec/quality?practice=0", ExecQ.path("bad", false))
    }
}

class SavedOrdersTest {
    private val all = listOf("market", "limit", "stop", "stop_limit", "trailing_stop")
    @Test fun parseTextApply() {
        val l = SavedOrders.parse(JSONObject("""{"presets":[{"name":"Small buy","side":"buy","type":"market","notional":500},{"name":"Risk 1","side":"buy","type":"limit","riskPct":1,"stopPct":5,"targetPct":10,"tif":"day"},{"name":"Walk","side":"buy","type":"limit","qty":10,"walk":true,"tif":"day"},{"name":"bad","type":"weird","qty":1}]}"""))
        assertEquals(3, l.size)
        assertEquals("Buy $500 · market", SavedOrders.text(l[0])); assertEquals("Buy with 1% of the account at risk · limit · stop 5%, target 10%", SavedOrders.text(l[1])); assertEquals("Buy 10 shares · limit that walks", SavedOrders.text(l[2]))
        val a = SavedOrders.apply(l[0], 100.0, 10_000.0, all, true); assertTrue(a.dollars); assertEquals("500", a.amount); assertFalse(a.bracket)
        val b = SavedOrders.apply(l[1], 100.0, 10_000.0, all, true); assertTrue(b.bracket); assertEquals("95.00", b.sl); assertEquals("110.00", b.tp); assertEquals("20", b.amount) // $100 at risk, $5 a share
        assertEquals("", SavedOrders.apply(l[1], 100.0, 10_000.0, all, false).amount) // never used without its stop
        assertEquals("", SavedOrders.apply(l[1], 100.0, 10_000.0, listOf("market"), true).amount)
        assertTrue(SavedOrders.apply(l[2], 100.0, 0.0, all, true).walk)
        assertEquals("10", SavedOrders.apply(l[1], 100.0, 10_000.0, all, true, cash = 1_050.0).amount) // capped to the cash
    }
    @Test fun fromTicketRules() {
        val (m, e0) = SavedOrders.fromTicket("Small", "buy", "market", true, 500.0, null, false, false, 100.0, null, null, null, false); assertNull(e0); assertEquals(500.0, m!!.getDouble("notional"), 0.0); assertFalse(m.has("tif"))
        val (b, _) = SavedOrders.fromTicket("Br", "buy", "limit", false, 10.0, null, true, true, 100.0, 110.0, 95.0, 1.0, false)
        assertEquals(5.0, b!!.getDouble("stopPct"), 1e-9); assertEquals(10.0, b.getDouble("targetPct"), 1e-9); assertEquals(1.0, b.getDouble("riskPct"), 1e-9); assertFalse(b.has("qty")); assertEquals("gtc", b.getString("tif"))
        assertNotNull(SavedOrders.fromTicket("Br", "buy", "market", false, 2.5, null, false, true, 100.0, 110.0, 95.0, null, false).second) // whole shares with a stop
        assertNotNull(SavedOrders.fromTicket("Sb", "sell", "market", false, 2.0, null, false, true, 100.0, 90.0, 105.0, null, false).second) // a sell never keeps exits
        assertNotNull(SavedOrders.fromTicket("", "buy", "market", true, 5.0, null, false, false, 1.0, null, null, null, false).second)
        val v = JSONObject("""{"oneTap":true,"presets":[{"name":"small","type":"market","qty":1}]}""")
        val (w, _) = SavedOrders.withPreset(v, m); assertEquals(1, w!!.getJSONArray("presets").length()); assertTrue(w.getBoolean("oneTap"))
        assertEquals(0, SavedOrders.without(w, "Small").getJSONArray("presets").length())
    }
}
