package com.brightolio.app

import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

/*
 * Typed views of the website's API answers (the same endpoints the website uses). Parsing is plain
 * Kotlin on org.json, so it is unit-tested on the JVM (DataTest).
 */

data class Bar(val t: Long, val o: Double, val h: Double, val l: Double, val c: Double, val v: Double)

data class Snap(val symbol: String, val price: Double?, val change: Double?, val changePct: Double?, val open: Double?, val high: Double?, val low: Double?, val prevClose: Double?, val volume: Double?)

data class Mover(val symbol: String, val price: Double?, val change: Double?, val pct: Double?)

data class News(val id: String, val headline: String, val summary: String, val source: String, val url: String, val at: Long, val symbols: List<String>, val image: String?)

data class Profile(val ticker: String, val name: String, val type: String, val sector: String, val hq: String, val overview: String, val holdings: List<String>, val risk: String?)

data class Hit(val symbol: String, val name: String, val exchange: String)

data class Position(val symbol: String, val qty: Double?, val avg: Double?, val price: Double?, val value: Double?, val pnl: Double?, val dayPl: Double?)

data class Account(
    val equity: Double?, val cash: Double?, val startCash: Double?, val lastEquity: Double?, val live: Boolean,
    val positions: List<Position>, val history: List<Pair<Long, Double>>,
) {
    val base: Double? get() = startCash ?: history.firstOrNull()?.second ?: equity
    val prev: Double? get() = lastEquity ?: history.dropLast(1).lastOrNull()?.second
    val day: Double? get() { val p = prev; return if (equity != null && p != null) equity - p else null }
    val dayPct: Double? get() = day?.let { d -> prev?.takeIf { it != 0.0 }?.let { d / it * 100 } }
    val total: Double? get() { val b = base; return if (equity != null && b != null) equity - b else null }
    val totalPct: Double? get() = total?.let { t -> base?.takeIf { it != 0.0 }?.let { t / it * 100 } }
    val invested: Double get() = positions.sumOf { it.value ?: 0.0 }
}

data class Order(val id: String, val symbol: String, val side: String, val qty: Double?, val notional: Double?, val status: String, val price: Double?, val detail: String, val at: Long, val paperOrderId: Long?) {
    val open: Boolean get() = status.startsWith("open") || status in setOf("new", "accepted", "pending_new", "partially_filled", "held")
}

data class Alert(val id: Long, val symbol: String, val op: String, val price: Double, val kind: String, val active: Boolean)

/** A chart range: the bars to ask for and how far back. */
enum class Range(val label: String, val timeframe: String, val days: Int) {
    D1("1D", "5Min", 1), W1("1W", "30Min", 7), M1("1M", "1Hour", 31), M3("3M", "1Day", 92), Y1("1Y", "1Day", 366), Y5("5Y", "1Week", 5 * 366);

    /** The start time for the API (ISO). A day chart looks back 4 days so weekends and holidays still show the last session. */
    fun start(now: Instant = Instant.now()): String = now.minusSeconds((if (this == D1) 4L else days.toLong()) * 86400L).toString()
}

object Parse {
    fun time(v: Any?): Long = when (v) {
        is Number -> v.toLong().let { if (it < 100_000_000_000L) it * 1000 else it }
        is String -> when {
            Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(v) -> runCatching { LocalDate.parse(v).atTime(16, 0).atZone(ZoneId.of("America/New_York")).toInstant().toEpochMilli() }.getOrDefault(0L)
            v.toLongOrNull() != null -> time(v.toLong())
            else -> runCatching { OffsetDateTime.parse(v).toInstant().toEpochMilli() }.getOrElse { runCatching { Instant.parse(v).toEpochMilli() }.getOrDefault(0L) }
        }
        else -> 0L
    }

    /** /alpaca/data/bars: {"AAPL": [{t,o,h,l,c,v}]}. A day chart keeps only the last session. */
    fun bars(root: JSONObject, symbol: String, range: Range): List<Bar> {
        val arr = root.optJSONArray(symbol) ?: root.optJSONObject("bars")?.optJSONArray(symbol) ?: return emptyList()
        val all = arr.objects().mapNotNull { b ->
            val c = b.num("c") ?: return@mapNotNull null
            Bar(time(b.opt("t")), b.num("o") ?: c, b.num("h") ?: c, b.num("l") ?: c, c, b.num("v") ?: 0.0)
        }.sortedBy { it.t }
        if (range != Range.D1 || all.isEmpty() || symbol.contains('/')) return all
        val ny = ZoneId.of("America/New_York")
        val lastDay = Instant.ofEpochMilli(all.last().t).atZone(ny).toLocalDate()
        return all.filter { Instant.ofEpochMilli(it.t).atZone(ny).toLocalDate() == lastDay }
    }

    /** /alpaca/data/snapshots: {"AAPL": {latestTrade, dailyBar, prevDailyBar, price, change, changePct}}. */
    fun snaps(root: JSONObject): Map<String, Snap> = root.keys().asSequence().mapNotNull { k ->
        val s = root.optJSONObject(k) ?: return@mapNotNull null
        val d = s.optJSONObject("dailyBar"); val p = s.optJSONObject("prevDailyBar")
        val price = s.num("price") ?: s.optJSONObject("latestTrade")?.num("p") ?: d?.num("c")
        val prev = p?.num("c")
        val change = s.num("change") ?: if (price != null && prev != null) price - prev else null
        val pct = s.num("changePct") ?: if (change != null && prev != null && prev != 0.0) change / prev * 100 else null
        k to Snap(k, price, change, pct, d?.num("o"), d?.num("h"), d?.num("l"), prev, d?.num("v"))
    }.toMap()

    /** /alpaca/data/movers: {gainers: [{symbol, price, change, percent_change}], losers: [...]}. */
    fun movers(root: JSONObject, key: String): List<Mover> = root.optJSONArray(key)?.objects()?.map {
        Mover(it.optString("symbol"), it.num("price"), it.num("change"), it.num("percent_change") ?: it.num("changePct"))
    }?.filter { it.symbol.isNotBlank() } ?: emptyList()

    /** /alpaca/data/most-actives: {most_actives: [{symbol, volume, trade_count}]}. */
    fun actives(root: JSONObject): List<String> = root.optJSONArray("most_actives")?.objects()?.map { it.optString("symbol") }?.filter { it.isNotBlank() } ?: emptyList()

    /** /alpaca/data/news: [{id, headline, summary, source, url, created_at, symbols, images}]. */
    fun news(arr: JSONArray): List<News> = arr.objects().mapNotNull { n ->
        val h = n.optString("headline").trim().ifBlank { return@mapNotNull null }
        val imgs = n.optJSONArray("images")?.objects().orEmpty()
        val img = (imgs.firstOrNull { it.optString("size") == "small" } ?: imgs.firstOrNull { it.optString("size") == "thumb" } ?: imgs.firstOrNull())?.optString("url")
        News(
            n.optString("id").ifBlank { h.hashCode().toString() }, h, n.optString("summary").trim(), n.optString("source").replaceFirstChar { it.uppercase() },
            n.optString("url"), time(n.opt("created_at")), n.optJSONArray("symbols")?.let { a -> (0 until a.length()).map { a.optString(it) } } ?: emptyList(),
            img?.takeIf { it.startsWith("https://") },
        )
    }

    /** /asset-profile/:sym: {profile: {...}, risk} or {profile: null, fallback: {ticker, name}}. */
    fun profile(root: JSONObject): Profile? {
        val p = root.optJSONObject("profile")
        if (p == null) {
            val f = root.optJSONObject("fallback") ?: return null
            val name = f.optString("name").takeIf { it.isNotBlank() && it != "null" } ?: return null
            return Profile(f.optString("ticker"), name, "", "", "", "", emptyList(), null)
        }
        val list = p.optJSONArray("keyProductsOrHoldings")
        return Profile(
            p.optString("ticker"), p.optString("name"), p.optString("assetType"), p.optString("sector"), p.optString("headquarters"), p.optString("overview"),
            list?.let { a -> (0 until a.length()).map { a.optString(it) } } ?: emptyList(),
            root.optString("risk").takeIf { it.isNotBlank() && it != "null" } ?: p.optString("riskBadge").takeIf { it.isNotBlank() && it != "null" },
        )
    }

    fun hits(arr: JSONArray): List<Hit> = arr.objects().map { Hit(it.optString("symbol"), it.optString("name"), it.optString("exchange")) }.filter { it.symbol.isNotBlank() }

    /** /account?account=…: the portfolio, its positions and its equity history. */
    fun account(a: JSONObject): Account = Account(
        equity = a.num("equity"), cash = a.num("cash"), startCash = a.num("startCash"), lastEquity = a.num("lastEquity"), live = a.optBoolean("live"),
        positions = a.optJSONArray("positions")?.objects()?.map {
            Position(it.optString("symbol"), it.num("qty"), it.num("avgPrice"), it.num("price"), it.num("value"), it.num("pnl"), it.num("dayPl"))
        } ?: emptyList(),
        history = a.optJSONArray("history")?.objects()?.mapIndexedNotNull { i, h ->
            val e = h.num("equity") ?: return@mapIndexedNotNull null
            val t = time(h.opt("at") ?: h.opt("t") ?: h.opt("date") ?: h.opt("day")).takeIf { it > 0 } ?: i.toLong()
            t to e
        } ?: emptyList(),
    )

    /** /orders?account=…: fills and open orders, newest first. */
    fun orders(arr: JSONArray): List<Order> = arr.objects().map { o ->
        Order(
            o.optString("id"), o.optString("symbol"), o.optString("side"), o.num("qty"), o.num("notional"), o.optString("status").ifBlank { "filled" }, o.num("price"),
            o.optString("source").takeIf { it.isNotBlank() && it != "null" } ?: "", time(o.opt("at")), if (o.has("orderId")) o.optLong("orderId") else null,
        )
    }

    fun alerts(arr: JSONArray): List<Alert> = arr.objects().map {
        Alert(it.optLong("id"), it.optString("symbol"), it.optString("op"), it.num("price") ?: 0.0, it.optString("kind").ifBlank { "price" }, it.optInt("active", 1) == 1)
    }

    private val hm = DateTimeFormatter.ofPattern("h:mm a", Locale.US)
    private val md = DateTimeFormatter.ofPattern("MMM d", Locale.US)
    private val mdy = DateTimeFormatter.ofPattern("MMM d, yyyy", Locale.US)

    /** The label under the finger on a chart. */
    fun chartTime(ms: Long, range: Range, zone: ZoneId = ZoneId.systemDefault()): String {
        val z: ZonedDateTime = Instant.ofEpochMilli(ms).atZone(zone)
        return when (range) { Range.D1 -> hm.format(z); Range.W1 -> md.format(z) + ", " + hm.format(z); Range.M1, Range.M3 -> md.format(z); else -> mdy.format(z) }
    }
}

/** Alert wording, like the website's alerts page. */
fun Alert.describe(): String = when {
    kind == "price" -> "$symbol ${if (op == "above") "rises above" else "falls below"} ${Fmt.price(price)}"
    kind.startsWith("pct") -> "$symbol ${if (op == "above") "is up" else "is down"} ${Fmt.qty(price)}% today"
    kind == "sma" -> "$symbol crosses ${if (op == "above") "above" else "below"} its ${price.toInt()}-day average"
    kind == "trend" -> "$symbol crosses ${if (op == "above") "above" else "below"} a trend line you drew"
    else -> "$symbol ${if (op == "above") "above" else if (op == "below") "below" else op} ${Fmt.qty(price)}"
}
