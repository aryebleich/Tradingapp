package com.brightfolio.app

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
 * Loads [block] when [keys] change, and again every [everyMs] while the screen is on top and the app is
 * open (0: never). Pull-to-refresh calls [Loaded.refresh].
 */
@Composable
fun <T> rememberLoaded(vararg keys: Any?, everyMs: Long = 0, block: suspend () -> T): Loaded<T> {
    val l = remember(*keys) { Loaded<T>() }
    LaunchedEffect(l, l.n) {
        l.busy = true
        try { l.data = block(); l.error = null }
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
                    try { l.data = block(); l.error = null } catch (e: CancellationException) { throw e } catch (_: Exception) {}
                }
            }
        }
    }
    return l
}
