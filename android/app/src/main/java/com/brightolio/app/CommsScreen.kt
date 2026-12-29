package com.brightolio.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Messages and calls in the app (MOBILE-37 part 5; the website's Comms Drawer, public/pages/comms.js, over
 * /api/comms). Only for members who were given a number. Privacy: the website keeps a text only in the browser that
 * received it and then tells the server it has it. This screen shows texts while it is open and keeps them in memory
 * only: it saves no text on the phone and never confirms them as received, so the browser's inbox still gets and
 * keeps them. Calls: the history here; placing a call needs the website's softphone.
 */
object Comms {
    data class Status(val enabled: Boolean, val configured: Boolean, val number: String?)
    data class Msg(val peer: String, val dir: String, val text: String, val at: Long, val sid: Long?, val status: String? = null, val sys: Boolean = false)
    data class Thread(val peer: String, val last: Msg, val count: Int)
    data class Call(val id: Long, val out: Boolean, val peerLast4: String, val status: String, val at: Long, val secs: Int, val seen: Boolean)

    const val PRIVACY = "Texts show here while this screen is open and are not kept on this phone. Your inbox on the website keeps your history."

    /** The website's toE164: 10 digits are US numbers, an 11-digit number starting with 1 too, or a full +number. */
    fun toE164(input: String): String? {
        val raw = input.trim()
        if (raw.isEmpty() || Regex("[^\\d\\s().+-]").containsMatchIn(raw)) return null
        val d = raw.filter { it.isDigit() }
        val n = when { raw.startsWith("+") -> "+$d"; d.length == 10 -> "+1$d"; d.length == 11 && d[0] == '1' -> "+$d"; else -> null }
        return n?.takeIf { Regex("^\\+[1-9]\\d{7,14}$").matches(it) }
    }
    fun mask(n: String) = if (n.isBlank()) "" else "••••" + n.filter { it.isDigit() }.takeLast(4)

    fun status(o: JSONObject) = Status(o.optBoolean("enabled"), o.optBoolean("configured"), o.optString("number").takeIf { it.isNotBlank() && it != "null" })

    /** Threads, newest first. */
    fun threads(msgs: List<Msg>): List<Thread> = msgs.groupBy { it.peer }.map { (p, l) -> Thread(p, l.maxBy { it.at }, l.size) }.sortedByDescending { it.last.at }

    /** One server-sent event from its lines ("event: x", "data: {...}"), or null. */
    fun event(lines: List<String>): Pair<String, JSONObject>? {
        val name = lines.firstOrNull { it.startsWith("event:") }?.substringAfter(':')?.trim() ?: "message"
        val data = lines.filter { it.startsWith("data:") }.joinToString("\n") { it.substringAfter(':').trimStart() }
        if (data.isBlank()) return null
        return runCatching { name to JSONObject(data) }.getOrNull()
    }

    /** What an event changes in the list kept in memory. Received texts are added once (a reconnect replays them). */
    fun apply(msgs: MutableList<Msg>, name: String, d: JSONObject) {
        when (name) {
            "sms.received" -> {
                val id = d.optLong("id").takeIf { it > 0 }
                if (id != null && msgs.any { it.dir == "in" && it.sid == id }) return
                msgs.add(Msg(d.optString("peer"), "in", d.optString("text"), d.optLong("at", System.currentTimeMillis()), id))
            }
            "sms.status" -> { val i = msgs.indexOfFirst { it.dir == "out" && it.sid == d.optLong("id") }; if (i >= 0) msgs[i] = msgs[i].copy(status = d.optString("status")) }
            "sms.optout" -> msgs.add(Msg(d.optString("peer"), "in", "This person replied STOP. You can't text them until they send START.", d.optLong("at", System.currentTimeMillis()), null, sys = true))
            "sms.optin" -> msgs.add(Msg(d.optString("peer"), "in", "This person sent START: you can text them again.", d.optLong("at", System.currentTimeMillis()), null, sys = true))
        }
    }

    fun calls(o: JSONObject) = o.optJSONArray("calls")?.objects().orEmpty().map {
        Call(it.optLong("id"), it.optString("direction") == "out", it.optString("peerLast4"), it.optString("status"), it.optLong("startedAt"), it.optInt("durationS"), it.optInt("seen") == 1 || it.optBoolean("seen"))
    }
    fun callLine(c: Call) = buildString {
        append(if (c.status == "missed") "Missed" else if (c.out) "Outgoing" else "Incoming")
        append(" · ••••").append(c.peerLast4.ifBlank { "????" })
        if (c.secs > 0) append(" · ").append(if (c.secs < 60) "${c.secs}s" else "${c.secs / 60}m ${c.secs % 60}s")
    }
}

@Composable
fun CommsScreen() {
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    val status = rememberLoaded("comms") { Comms.status(Api.obj("/comms/status")) }
    val msgs = remember { mutableStateListOf<Comms.Msg>() }
    var tab by remember { mutableStateOf("Texts") }
    var peer by remember { mutableStateOf<String?>(null) }
    var composing by remember { mutableStateOf(false) }
    var live by remember { mutableStateOf(false) }
    var callsKey by remember { mutableStateOf(0) }
    val on = status.data?.enabled == true
    // The live stream, only while this screen is open. Nothing is written to the phone and nothing is acknowledged.
    DisposableEffect(on) {
        val job = if (!on) null else scope.launch {
            while (isActive) {
                runCatching {
                    withContext(Dispatchers.IO) {
                        val c = URL(Api.base + "/api/comms/events").openConnection() as HttpURLConnection
                        try {
                            c.setRequestProperty("Accept", "text/event-stream"); c.setRequestProperty("X-Requested-With", "qp")
                            c.setRequestProperty("User-Agent", "BrightolioAndroid/" + BuildConfig.VERSION_NAME)
                            Api.cookieHeader()?.let { c.setRequestProperty("Cookie", it) }
                            c.connectTimeout = 15000; c.readTimeout = 60000
                            if (c.responseCode != 200) error("stream ${c.responseCode}")
                            live = true
                            val buf = mutableListOf<String>()
                            c.inputStream.bufferedReader().useLines { lines ->
                                for (l in lines) {
                                    if (!isActive) break
                                    if (l.isNotEmpty()) { buf.add(l); continue }
                                    val ev = Comms.event(buf); buf.clear()
                                    if (ev != null) withContext(Dispatchers.Main) {
                                        Comms.apply(msgs, ev.first, ev.second)
                                        if (ev.first.startsWith("call.")) callsKey++
                                    }
                                }
                            }
                        } finally { c.disconnect() }
                    }
                }
                live = false
                delay(5000)
            }
        }
        onDispose { job?.cancel(); msgs.clear() }
    }
    Column(Modifier.fillMaxSize()) {
        BackHeader(if (peer != null) Comms.mask(peer!!).ifBlank { "Conversation" } else "Messages and calls") { if (peer != null || composing) { peer = null; composing = false } else app.back() }
        val st = status.data
        when {
            st == null && status.error == null -> Box(Modifier.padding(20.dp)) { SkeletonRows(4) }
            st == null -> Box(Modifier.padding(20.dp)) { Problem(status.error ?: "", status::refresh) }
            !st.enabled -> Empty(Icons.Outlined.Forum, "Not set up for your account", "Messages and calls work once you are given a Brightolio phone number.")
            peer != null || composing -> Conversation(peer, msgs, st) { sent -> peer = sent; composing = false }
            else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
                Text(listOfNotNull(st.number?.let { "Your number ${Comms.mask(it)}" }, if (live) "Live" else "Connecting…").joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall, color = if (live) Pal.up else Pal.muted, modifier = Modifier.padding(horizontal = 20.dp))
                if (!st.configured) Banner("The text and call service isn't connected on the server yet, so nothing can be sent.", Pal.live, Modifier.padding(horizontal = 20.dp, vertical = 6.dp))
                Segmented(listOf("Texts", "Calls"), tab, { it }, Modifier.padding(horizontal = 20.dp, vertical = 10.dp)) { tab = it }
                if (tab == "Texts") {
                    Text(Comms.PRIVACY, style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp))
                    SoftButton("New message", Modifier.padding(horizontal = 20.dp, vertical = 10.dp).fillMaxWidth()) { composing = true }
                    val th = Comms.threads(msgs)
                    if (th.isEmpty()) Text("No texts since you opened this screen.", color = Pal.muted, modifier = Modifier.padding(20.dp))
                    for (t in th) Glass(Modifier.padding(horizontal = 20.dp, vertical = 4.dp).fillMaxWidth().pressable(label = "Open conversation") { peer = t.peer }) {
                        Text(Comms.mask(t.peer), style = MaterialTheme.typography.titleSmall)
                        Text(t.last.text, style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 2)
                    }
                } else CallsTab(callsKey)
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

@Composable
private fun CallsTab(key: Int) {
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val calls = rememberLoaded(key) { Comms.calls(Api.obj("/comms/calls")).also { l -> if (l.any { !it.seen && it.status == "missed" }) runCatching { Api.post("/comms/calls/seen") } } }
    Column(Modifier.padding(horizontal = 20.dp)) {
        Text("Calls are made and answered on the website for now: they need its softphone and your microphone.", style = MaterialTheme.typography.bodySmall, color = Pal.faint)
        SoftButton("Call from the website (opens your browser)", Modifier.padding(vertical = 10.dp).fillMaxWidth()) { openWeb(ctx, "/app#/dashboard") }
        val l = calls.data
        when {
            l == null && calls.error == null -> SkeletonRows(3)
            l == null -> Problem(calls.error ?: "", calls::refresh)
            l.isEmpty() -> Text("No calls yet.", color = Pal.muted)
            else -> for (c in l) Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(Comms.callLine(c), style = MaterialTheme.typography.bodyMedium, color = if (c.status == "missed") Pal.down else MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
                Text(Admin.date(c.at), style = MaterialTheme.typography.bodySmall, color = Pal.muted)
            }
        }
    }
}

@Composable
private fun Conversation(peer: String?, msgs: MutableList<Comms.Msg>, st: Comms.Status, onSent: (String) -> Unit) {
    val act = rememberAction()
    var to by remember { mutableStateOf("") }
    var text by remember { mutableStateOf("") }
    var agreed by remember { mutableStateOf(false) }
    var needsAgree by remember { mutableStateOf(peer == null) }
    Column(Modifier.fillMaxSize().imePadding().navigationBarsPadding()) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp)) {
            if (peer == null) Input(to, { to = it.take(20) }, "To (phone number)", Modifier.fillMaxWidth(), hint = "845 555 1234")
            for (m in msgs.filter { it.peer == peer }.sortedBy { it.at }) {
                val mine = m.dir == "out"
                Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start) {
                    Glass(Modifier.fillMaxWidth(0.8f)) {
                        Text(m.text, style = MaterialTheme.typography.bodyMedium, color = if (m.sys) Pal.muted else MaterialTheme.colorScheme.onSurface)
                        Text(Admin.date(m.at) + (m.status?.let { " · $it" } ?: ""), style = MaterialTheme.typography.labelSmall, color = Pal.faint)
                    }
                }
            }
        }
        ActionResult(act, Modifier.padding(horizontal = 20.dp))
        if (needsAgree) Row(Modifier.padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Checkbox(agreed, { agreed = it })
            Text("This person agreed to receive text messages from me.", style = MaterialTheme.typography.bodySmall)
        }
        Row(Modifier.padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Input(text, { text = it.take(1600) }, "Message", Modifier.weight(1f))
            Spacer(Modifier.width(8.dp))
            val dest = peer ?: Comms.toE164(to)
            SoftButton("Send", enabled = st.configured && dest != null && text.isNotBlank() && (!needsAgree || agreed)) {
                val n = dest ?: return@SoftButton
                val body = text
                act.run {
                    try {
                        val r = Api.post("/comms/sms/send", JSONObject().put("to", n).put("text", body).apply { if (needsAgree) put("attest", true) })
                        msgs.add(Comms.Msg(n, "out", body, System.currentTimeMillis(), r.optLong("id").takeIf { it > 0 }, r.optString("status", "queued")))
                        text = ""; agreed = false; needsAgree = false; onSent(n); null
                    } catch (e: ApiException) {
                        if (e.data?.optBoolean("needsConsent") == true) needsAgree = true
                        throw e
                    }
                }
            }
        }
    }
}
