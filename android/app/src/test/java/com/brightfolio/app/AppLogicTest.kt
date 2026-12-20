package com.brightfolio.app

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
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
