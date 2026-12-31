package com.brightolio.app

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException

/**
 * POSCL-01 in the app: the server says on GET /api/sync/stream when an order ran anywhere (a schedule, a bot, a text,
 * the website or another phone), as `event: changed` with topic "holdings". The app then reloads what it shows, so a
 * position closed elsewhere leaves the lists at once instead of at the next refresh. Nothing of the content travels on
 * the stream. One connection while the app is in front; it reconnects with the same backoff as live prices.
 */
object HeldSync {
    /** The screen id the server accepts (6 to 16 lowercase letters or digits). */
    const val SCREEN = "androidapp"
    /** Topics that mean "what you hold or your orders changed": reload. */
    private val RELOAD = setOf("holdings")
    /** Whether one event on the stream should reload the screens. */
    fun reloads(e: LiveParse.Event) = e.name == "changed" && runCatching { JSONObject(e.data).optString("topic") }.getOrDefault("") in RELOAD
    /** Several orders at once reload once: at most every [GAP_MS]. */
    const val GAP_MS = 1500L
    fun due(last: Long, now: Long) = now - last >= GAP_MS

    /** Runs until cancelled (the app leaves the front). [bump] runs on the main thread. */
    suspend fun follow(bump: () -> Unit) {
        var attempt = 0
        var last = 0L
        while (true) {
            val outcome = try {
                withContext(Dispatchers.IO) {
                    val c = Api.openStream("/sync/stream?screen=$SCREEN")
                    try {
                        val reader = LiveParse.Reader()
                        c.inputStream.bufferedReader().use { r ->
                            while (true) {
                                val e = reader.line(r.readLine() ?: break) ?: continue
                                if (e.name == "hello") attempt = 0
                                if (reloads(e) && due(last, System.currentTimeMillis())) { last = System.currentTimeMillis(); withContext(Dispatchers.Main) { bump() } }
                            }
                        }
                    } finally { c.disconnect() }
                    "ended"
                }
            } catch (e: ApiException) { if (e.status == 401 || e.status == 403) "stop" else "retry" } catch (e: IOException) { "retry" }
            if (outcome == "stop") return
            delay(LiveParse.backoffMs(attempt++, (0L..1000L).random()))
        }
    }
}
