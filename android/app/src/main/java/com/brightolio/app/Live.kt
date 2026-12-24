package com.brightolio.app

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException

/** One live price update for a symbol (a trade, a quote, or both merged). */
data class Tick(val symbol: String, val price: Double?, val bid: Double?, val ask: Double?, val at: Long)

/** How the live feed is doing, for the small dot beside a price. */
enum class LiveState { Off, Connecting, Live, Unavailable }

/**
 * The server-sent events from GET /api/alpaca/stream, read without Android so they are unit tested:
 * `event: hello` says whether live prices are on; plain `data:` lines carry an array of updates.
 */
object LiveParse {
    class Event(val name: String, val data: String)

    /** Splits a stream into events: blank lines end an event; `:` lines are pings. */
    class Reader {
        private var name = "message"
        private val data = StringBuilder()
        fun line(l: String): Event? {
            if (l.isEmpty()) {
                if (data.isEmpty()) { name = "message"; return null }
                val e = Event(name, data.toString().removeSuffix("\n")); name = "message"; data.clear(); return e
            }
            if (l.startsWith(":")) return null
            val k = l.substringBefore(':'); val v = l.substringAfter(':', "").removePrefix(" ")
            when (k) { "event" -> name = v; "data" -> data.append(v).append('\n') }
            return null
        }
    }

    fun updates(data: String, now: Long): List<Tick> {
        val arr = runCatching { JSONArray(data) }.getOrNull() ?: runCatching { JSONArray().put(JSONObject(data)) }.getOrNull() ?: return emptyList()
        return arr.objects().mapNotNull { o ->
            val s = o.optString("symbol").uppercase().ifBlank { return@mapNotNull null }
            Tick(s, o.num("price")?.takeIf { it > 0 }, o.num("bid")?.takeIf { it > 0 }, o.num("ask")?.takeIf { it > 0 }, now)
        }
    }

    /** A new update on top of the last: fields it leaves out keep their last value. */
    fun merge(old: Tick?, new: Tick) = if (old == null) new else Tick(new.symbol, new.price ?: old.price, new.bid ?: old.bid, new.ask ?: old.ask, new.at)

    /** Today's change recomputed from a live price and yesterday's close. */
    fun withLive(s: Snap?, t: Tick?): Snap? {
        val p = t?.price ?: return s
        if (s == null) return Snap(t.symbol, p, null, null, null, null, null, null, null)
        val prev = s.prevClose
        return s.copy(price = p, change = prev?.let { p - it } ?: s.change, changePct = prev?.takeIf { it > 0 }?.let { (p - it) / it * 100 } ?: s.changePct)
    }

    /** Wait before reconnecting: 1, 2, 4… seconds, at most 30, plus up to a second of jitter. */
    fun backoffMs(attempt: Int, jitter: Long) = minOf(30_000L, 1000L shl minOf(attempt, 5)) + jitter

    fun symbolsParam(symbols: Collection<String>) = symbols.map { it.trim().uppercase() }.filter { Regex("^[A-Z0-9.\\-]{1,12}(/[A-Z]{3,4})?$").matches(it) }.distinct().sorted().take(30)
}

/**
 * One shared live connection for the whole app. Screens ask for symbols with [rememberLive]; the set is
 * counted, so a symbol stays followed while any screen on top shows it, and the stream is reopened only
 * when the set changes. It stops when no screen is in the foreground, and reconnects with backoff.
 */
@OptIn(FlowPreview::class)
object Live {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val counts = HashMap<String, Int>()
    private val wanted = MutableStateFlow<List<String>>(emptyList())
    private val _ticks = MutableStateFlow<Map<String, Tick>>(emptyMap())
    private val _state = MutableStateFlow(LiveState.Off)
    val ticks: StateFlow<Map<String, Tick>> = _ticks.asStateFlow()
    val state: StateFlow<LiveState> = _state.asStateFlow()
    /** Off in screenshot tests that don't want a stream. */
    @Volatile var enabled = true

    init {
        scope.launch {
            wanted.debounce(250).distinctUntilChanged().collectLatest { syms ->
                if (syms.isEmpty() || !enabled) { _state.value = LiveState.Off; return@collectLatest }
                follow(syms)
            }
        }
    }

    @Synchronized fun acquire(symbols: List<String>) { for (s in symbols) counts[s] = (counts[s] ?: 0) + 1; publish() }
    @Synchronized fun release(symbols: List<String>) { for (s in symbols) { val n = (counts[s] ?: 0) - 1; if (n <= 0) counts.remove(s) else counts[s] = n }; publish() }
    private fun publish() { wanted.value = LiveParse.symbolsParam(counts.keys) }

    private suspend fun follow(syms: List<String>) {
        var attempt = 0
        while (true) {
            _state.value = if (attempt == 0) LiveState.Connecting else _state.value
            val outcome = runCatching { stream(syms) { attempt = 0 } }.getOrElse { e -> if (e is ApiException && (e.status == 401 || e.status == 403)) "stop" else "retry" }
            if (outcome == "off" || outcome == "stop") { _state.value = LiveState.Unavailable; awaitCancellation() }
            _state.value = LiveState.Connecting
            delay(LiveParse.backoffMs(attempt++, (0L..1000L).random()))
        }
    }

    /** Reads one connection until it ends. Returns "off" when the server says live prices are not on. */
    private suspend fun stream(syms: List<String>, onOpen: () -> Unit): String = coroutineScope {
        val c = Api.openStream("/alpaca/stream?symbols=" + java.net.URLEncoder.encode(syms.joinToString(","), "UTF-8"))
        // Closing the connection is what unblocks the read when the symbols change or the app goes away.
        val closer = launch { try { awaitCancellation() } finally { c.disconnect() } }
        try {
            withContext(Dispatchers.IO) {
                val reader = LiveParse.Reader()
                c.inputStream.bufferedReader().use { r ->
                    while (true) {
                        val line = r.readLine() ?: break
                        val e = reader.line(line) ?: continue
                        if (e.name == "hello") {
                            if (!runCatching { JSONObject(e.data).optBoolean("live") }.getOrDefault(false)) return@withContext "off"
                            _state.value = LiveState.Live; onOpen()
                        } else if (e.name == "message") {
                            val now = System.currentTimeMillis()
                            val ups = LiveParse.updates(e.data, now)
                            if (ups.isNotEmpty()) _ticks.update { m -> m.toMutableMap().apply { for (t in ups) put(t.symbol, LiveParse.merge(get(t.symbol), t)) } }
                        }
                    }
                }
                "ended"
            }
        } catch (e: IOException) { "ended" } finally { closer.cancel() }
    }
}

/**
 * Follows [symbols] live while this screen is started, and gives their latest updates. Polling screens
 * keep their own refresh; a live price simply wins while it is fresh.
 */
@Composable
fun rememberLive(symbols: List<String>): Map<String, Tick> {
    val key = symbols.joinToString(",")
    LifecycleStartEffect(key) {
        val list = symbols.toList()
        Live.acquire(list)
        onStopOrDispose { Live.release(list) }
    }
    val all by Live.ticks.collectAsStateWithLifecycle()
    return remember(all, key) { symbols.mapNotNull { s -> all[s.uppercase()]?.let { s to it } }.toMap() }
}

/** A small dot: green and steady when prices are streaming, grey otherwise. */
@Composable
fun LiveDot(modifier: Modifier = Modifier) {
    val st by Live.state.collectAsStateWithLifecycle()
    val c by animateColorAsState(if (st == LiveState.Live) Pal.up else Pal.faint.copy(alpha = 0.5f), tween(400), label = "live")
    Box(modifier.size(7.dp).clip(CircleShape).background(c))
}

/** A soft green or red wash behind a price for a moment when it ticks up or down. */
@Composable
fun Modifier.tickFlash(price: Double?): Modifier {
    var last by remember { mutableStateOf(price) }
    var tint by remember { mutableStateOf(Color.Transparent) }
    val up = Pal.up; val down = Pal.down
    LaunchedEffect(price) {
        val was = last; last = price
        if (was != null && price != null && price != was) {
            tint = (if (price > was) up else down).copy(alpha = 0.18f); delay(450); tint = Color.Transparent
        }
    }
    val c by animateColorAsState(tint, tween(if (tint == Color.Transparent) 600 else 120), label = "flash")
    return this.clip(RoundedCornerShape(8.dp)).background(c)
}
