package com.brightolio.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import org.json.JSONObject
import java.net.URLEncoder

/** The API calls behind the app's screens. Market data comes from the same sources and labels as the website. */
object Repo {
    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    suspend fun account(account: String): Account = Parse.account(Api.obj("/account?account=${enc(account)}"))

    suspend fun quote(symbol: String, account: String, side: String = "buy"): JSONObject =
        Api.obj("/desk/quote/${enc(symbol.uppercase())}?account=${enc(account)}&side=$side")

    /** Today's price and change for each symbol. Without the market-data source, the last price only. */
    suspend fun snaps(symbols: List<String>): Map<String, Snap> {
        if (symbols.isEmpty()) return emptyMap()
        return try {
            Parse.snaps(Api.obj("/alpaca/data/snapshots?symbols=${enc(symbols.joinToString(","))}"))
        } catch (e: ApiException) {
            if (e.status == 0) throw e
            coroutineScope {
                symbols.map { s ->
                    async { s to runCatching { Api.obj("/quote/${enc(s)}").num("price") }.getOrNull() }
                }.awaitAll().associate { (s, p) -> s to Snap(s, p, null, null, null, null, null, null, null) }
            }
        }
    }

    suspend fun bars(symbol: String, range: Range): List<Bar> =
        Parse.bars(Api.obj("/alpaca/data/bars?symbols=${enc(symbol)}&timeframe=${range.timeframe}&start=${enc(range.start())}&limit=2000"), symbol, range)

    /** Today's line of each symbol, in one call (watchlist sparklines). */
    suspend fun sparks(symbols: List<String>): Map<String, List<Double>> {
        if (symbols.isEmpty()) return emptyMap()
        val root = Api.obj("/alpaca/data/bars?symbols=${enc(symbols.joinToString(","))}&timeframe=15Min&start=${enc(Range.D1.start())}&limit=5000")
        return symbols.associateWith { s -> Parse.bars(root, s, Range.D1).map { it.c } }.filterValues { it.size > 1 }
    }

    suspend fun movers(): Pair<List<Mover>, List<Mover>> {
        val r = Api.obj("/alpaca/data/movers?market=stocks&top=10")
        return Parse.movers(r, "gainers") to Parse.movers(r, "losers")
    }

    suspend fun actives(): List<String> = Parse.actives(Api.obj("/alpaca/data/most-actives?by=volume&top=12"))

    suspend fun news(symbols: List<String>? = null, limit: Int = 20): List<News> =
        Parse.news(Api.arr("/alpaca/data/news?limit=$limit" + (symbols?.takeIf { it.isNotEmpty() }?.let { "&symbols=" + enc(it.joinToString(",")) } ?: "")))

    suspend fun profile(symbol: String): Profile? = runCatching { Parse.profile(Api.obj("/asset-profile/${enc(symbol)}")) }.getOrNull()

    suspend fun search(q: String): List<Hit> = Parse.hits(Api.arr("/alpaca/assets/search?q=${enc(q)}"))

    suspend fun orders(account: String): List<Order> = Parse.orders(Api.arr("/orders?account=${enc(account)}"))

    suspend fun cancel(o: Order, account: String) {
        if (o.paperOrderId != null) Api.call("DELETE", "/paper/orders/${o.paperOrderId}")
        else Api.call("DELETE", "/alpaca/orders/${enc(o.id)}?acct=${enc(account)}")
    }

    suspend fun alerts(): List<Alert> = Parse.alerts(Api.arr("/alerts"))
    suspend fun addAlert(symbol: String, op: String, price: Double, kind: String = "price") {
        Api.post("/alerts", JSONObject().put("symbol", symbol).put("op", op).put("price", price).put("kind", kind))
    }
    suspend fun setAlert(id: Long, active: Boolean) { Api.call("PUT", "/alerts/$id", JSONObject().put("active", active)) }
    suspend fun deleteAlert(id: Long) { Api.call("DELETE", "/alerts/$id") }
}

/** A value that loads in the background, keeps showing the last answer while it refreshes, and can poll. */
@Stable
class Loaded<T> {
    var data by mutableStateOf<T?>(null)
    var error by mutableStateOf<String?>(null)
    var busy by mutableStateOf(true)
    internal var n by mutableIntStateOf(0)
    fun refresh() { n++ }
}

/**
 * The last answer of the main screens' loads, kept in memory (PERF-05): coming back to a tab shows it at once
 * and refreshes it quietly, instead of loading placeholders on every visit. Only loads that pass a [cache]
 * name use it; the name must say everything the answer depends on (for example "account:paper"). Cleared on
 * sign-out (Api.forget).
 */
object LoadedCache {
    private const val MAX = 80
    private val m = object : LinkedHashMap<String, Any>(MAX, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Any>?) = size > MAX
    }
    @Synchronized fun get(key: String): Any? = m[key]
    @Synchronized fun put(key: String, v: Any?) { if (v == null) m.remove(key) else m[key] = v }
    @Synchronized fun clear() = m.clear()
    @Synchronized fun size() = m.size
}

/**
 * Loads [block] when [keys] change, and again every [everyMs] while the screen is on top and the app is
 * open (0: never). Pull-to-refresh calls [Loaded.refresh]. With [cache], the last answer under that name is
 * shown at once while it reloads (see [LoadedCache]).
 */
@Composable
fun <T> rememberLoaded(vararg keys: Any?, everyMs: Long = 0, cache: String? = null, block: suspend () -> T): Loaded<T> {
    val l = remember(*keys) {
        Loaded<T>().also { fresh ->
            @Suppress("UNCHECKED_CAST")
            if (cache != null) (LoadedCache.get(cache) as T?)?.let { fresh.data = it }
        }
    }
    LaunchedEffect(l, l.n) {
        l.busy = true
        try { l.data = block(); l.error = null; if (cache != null) LoadedCache.put(cache, l.data) }
        catch (e: CancellationException) { throw e }
        catch (e: ApiException) { l.error = e.message }
        catch (e: Exception) { l.error = "Something went wrong loading this. Try again." }
        finally { l.busy = false }
    }
    if (everyMs > 0) {
        val owner = LocalLifecycleOwner.current
        LaunchedEffect(l, owner) {
            owner.repeatOnLifecycle(Lifecycle.State.RESUMED) {
                while (true) {
                    delay(everyMs)
                    try { l.data = block(); l.error = null; if (cache != null) LoadedCache.put(cache, l.data) } catch (e: CancellationException) { throw e } catch (_: Exception) {}
                }
            }
        }
    }
    return l
}

/**
 * POS-07 in the app: a closed position leaves the lists at once, however it was closed (the website, a bot, the
 * broker). GET /api/positions/held answers which symbols each account still holds. Only rows that were on screen
 * before the question are dropped (a position bought meanwhile stays), and an account that didn't answer never
 * loses a row. After a drop the account is read again, so cash and totals follow.
 */
object Held {
    fun norm(s: String) = s.replace("/", "").uppercase()
    /** The symbols the account holds, or null when it didn't answer (or the answer is not one we know). */
    fun parse(d: JSONObject, account: String): Set<String>? {
        val a = d.optJSONObject("accounts")?.optJSONObject(account) ?: return null
        if (a.optBoolean("error")) return null
        val h = a.optJSONObject("held") ?: return null
        return h.keys().asSequence().filter { (h.optDouble(it, 0.0)) != 0.0 }.map(::norm).toSet()
    }
    /** How long to wait before the next question: the server's every, at least 2 seconds. */
    fun every(d: JSONObject): Long = d.optLong("every", 4000L).coerceIn(2000L, 60_000L)
    fun gone(before: List<String>, held: Set<String>): Set<String> = before.map(::norm).filter { it !in held }.toSet()
    /** The wait after a failed question: long when the server doesn't have it yet or asks us to slow down. */
    fun backoff(status: Int?): Long = when (status) { 404 -> 120_000L; 429 -> 60_000L; else -> 15_000L }
}

@Composable
fun WatchHeld(acct: Loaded<Account>, account: String) {
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(acct, account, owner) {
        owner.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            var wait = 3000L
            while (true) {
                delay(wait)
                val before = acct.data?.positions?.map { it.symbol }.orEmpty()
                if (before.isEmpty()) { wait = 5000L; continue }
                val d = try { Api.obj("/positions/held?accounts=" + URLEncoder.encode(account, "UTF-8")) }
                    catch (e: CancellationException) { throw e }
                    catch (e: ApiException) { wait = Held.backoff(e.status); continue }
                    catch (e: Exception) { wait = Held.backoff(null); continue }
                wait = Held.every(d)
                val held = Held.parse(d, account) ?: continue
                val gone = Held.gone(before, held)
                if (gone.isNotEmpty()) {
                    acct.data?.let { a -> acct.data = a.copy(positions = a.positions.filter { Held.norm(it.symbol) !in gone }) }
                    acct.refresh()
                }
            }
        }
    }
}
