package com.brightolio.app

import org.json.JSONArray
import org.json.JSONObject
import org.robolectric.RuntimeEnvironment
import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread
import java.net.URLDecoder

/** A tiny local HTTP server with the fake API (Fake.answer): one answer per connection, then close. Shared by Shots and Speed. */
object FakeApi {
    private lateinit var server: ServerSocket
    /** Every API path asked for, in order (the speed check counts them). */
    val log: MutableList<String> = java.util.Collections.synchronizedList(mutableListOf())
    /** Answers still being sent; the live price stream is not counted. */
    val inFlight = java.util.concurrent.atomic.AtomicInteger()
    @Volatile var lastDone = 0L

    fun start() {
        server = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
        thread(isDaemon = true) {
            while (!server.isClosed) {
                val sock = runCatching { server.accept() }.getOrNull() ?: break
                inFlight.incrementAndGet()
                thread(isDaemon = true) {
                    var counted = true
                    fun done() { if (counted) { counted = false; lastDone = System.nanoTime(); inFlight.decrementAndGet() } }
                    try { sock.use { c ->
                        val r = c.getInputStream().bufferedReader()
                        val line = r.readLine() ?: return@use
                        while (true) { val h = r.readLine() ?: break; if (h.isEmpty()) break }
                        val target = line.split(" ").getOrElse(1) { "/" }
                        val path = target.substringBefore("?").removePrefix("/api")
                        val q = target.substringAfter("?", "").split("&").mapNotNull { it.split("=", limit = 2).takeIf { p -> p.size == 2 } }
                            .associate { (k, v) -> k to URLDecoder.decode(v, "UTF-8") }
                        log.add(path)
                        if (path == "/alpaca/stream") {
                            done()
                            // A short live stream: hello, one burst of prices, then the stream ends (the app reconnects).
                            val ev = "event: hello\ndata: {\"live\":true,\"source\":\"Test feed\"}\n\ndata: " + JSONArray(q["symbols"].orEmpty().split(",").filter { it.isNotBlank() }.map { s -> JSONObject().put("symbol", s).put("price", Fake.price(s) * 1.004).put("bid", Fake.price(s) * 1.0035).put("ask", Fake.price(s) * 1.0045) }) + "\n\n"
                            val o = c.getOutputStream()
                            o.write("HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n".toByteArray()); o.write(ev.toByteArray()); o.flush()
                            Thread.sleep(1500)
                            return@use
                        }
                        val body = Fake.answer(path, q).toString().toByteArray()
                        val o = c.getOutputStream()
                        o.write("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n".toByteArray())
                        o.write(body); o.flush()
                    } } finally { done() }
                }
            }
        }
        LoadedCache.clear()
        Api.init(RuntimeEnvironment.getApplication())
        Api.base = "http://127.0.0.1:${server.localPort}"
        Api.remember("example-session")
    }

    fun stop() { server.close(); log.clear(); inFlight.set(0) }
}
