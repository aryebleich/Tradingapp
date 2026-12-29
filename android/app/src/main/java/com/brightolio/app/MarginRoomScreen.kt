package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import org.json.JSONObject

/**
 * MARGIN-02 in the app: the intraday margin meter (the website's public/margin-room.js, GET /api/invest/margin/room).
 * How much room an account has before an intraday margin deficit, the lowest room seen today and what one order
 * would do to it. It reads only and sends no order. The words are the website's.
 */
object MarginRoom {
    data class Room(val equity: Double, val required: Double, val room: Double, val usedPct: Int, val loan: Double, val borrowed: Boolean, val fallPct: Double?, val level: String)
    data class Order(val symbol: String, val price: Double, val value: Double, val rate: Double, val leveraged: Boolean)
    data class Data(val live: Boolean, val estimated: Boolean, val now: Room, val lowRoom: Double, val lowAt: Long, val rules: List<Pair<String, String>>, val order: Order?, val after: Room?)

    val LEVELS = mapOf("ok" to "Plenty of room", "watch" to "Keep an eye on it", "tight" to "Little room left", "over" to "No room left")

    private fun room(o: JSONObject) = Room(o.num("equity") ?: 0.0, o.num("required") ?: 0.0, o.num("room") ?: 0.0, o.optInt("usedPct"), o.num("loan") ?: 0.0,
        o.optBoolean("borrowed"), o.num("fallPct"), o.optString("level", "ok"))

    fun parse(d: JSONObject): Data {
        val low = d.optJSONObject("low") ?: JSONObject()
        val rules = d.optJSONArray("rules")?.let { a -> (0 until a.length()).mapNotNull { i -> a.optJSONArray(i)?.let { it.optString(0) to it.optString(1) } } }.orEmpty()
        val o = d.optJSONObject("order")
        return Data(d.optBoolean("live"), d.optBoolean("estimated"), room(d.optJSONObject("now") ?: JSONObject()), low.num("room") ?: 0.0, low.optLong("at"), rules,
            o?.let { Order(it.optString("symbol"), it.num("price") ?: 0.0, it.num("value") ?: 0.0, it.num("rate") ?: 0.3, it.optBoolean("leveraged")) },
            d.optJSONObject("after")?.let(::room))
    }

    fun usd(v: Double) = (if (v < 0) "−" else "") + Fmt.money(kotlin.math.abs(v))

    /** The website's sentence under the meter. */
    fun summary(m: Room): String = when {
        !m.borrowed -> "You have not borrowed and have no short position, so a margin deficit can't happen today."
        m.level == "over" -> "Your equity is below what is required. Add money or close positions; your broker may close them for you."
        m.fallPct != null -> "If everything you hold fell about ${Analyze.n(m.fallPct)}%, there would be no room left."
        else -> "You have borrowed money or a short position, so watch this during the day."
    }

    fun query(account: String, symbol: String? = null, side: String = "buy", qty: String = ""): String = buildString {
        append("/invest/margin/room?account=").append(java.net.URLEncoder.encode(account, "UTF-8"))
        if (symbol != null) append("&symbol=").append(java.net.URLEncoder.encode(symbol, "UTF-8")).append("&side=").append(side).append("&qty=").append(java.net.URLEncoder.encode(qty, "UTF-8"))
    }
}

@Composable
fun MarginRoomScreen() {
    val app = LocalApp.current
    val data = rememberLoaded(app.account, app.version, everyMs = 30_000) { MarginRoom.parse(Api.obj(MarginRoom.query(app.account))) }
    val act = rememberAction()
    var side by remember { mutableStateOf("buy") }
    var symbol by remember { mutableStateOf("") }
    var qty by remember { mutableStateOf("") }
    var tried by remember { mutableStateOf<MarginRoom.Data?>(null) }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Intraday margin room") { app.back() }
        val d = data.data
        when {
            d == null && data.error == null -> Box(Modifier.padding(20.dp)) { SkeletonRows(4) }
            d == null -> Box(Modifier.padding(20.dp)) { Problem(data.error ?: "", data::refresh) }
            else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
                Text(if (app.account == "paper") "Paper account" else app.accountName, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp))
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()) {
                    Meter(d.now)
                    Spacer(Modifier.height(10.dp))
                    Stats(listOf(
                        "Room left" to MarginRoom.usd(d.now.room),
                        (if (d.estimated) "Required (estimated at 30%)" else "Required (from your broker)") to MarginRoom.usd(d.now.required),
                        "Borrowed" to MarginRoom.usd(d.now.loan),
                        "Lowest seen today" to MarginRoom.usd(d.lowRoom),
                    ))
                    Text(MarginRoom.summary(d.now), style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 8.dp))
                }
                Section("Try an order", "See what buying or selling would do to your room. Nothing is sent.", Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    Segmented(listOf("buy", "sell"), side, { it.replaceFirstChar(Char::uppercase) }) { side = it }
                    Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Input(symbol, { symbol = it.uppercase().take(15) }, "Symbol", Modifier.weight(1f))
                        Input(qty, { qty = it.filter { c -> c.isDigit() || c == '.' }.take(10) }, "Shares", Modifier.weight(1f), number = true)
                    }
                    SoftButton("Show the effect", Modifier.fillMaxWidth().padding(top = 8.dp), enabled = symbol.isNotBlank() && (qty.toDoubleOrNull() ?: 0.0) > 0) {
                        act.run { tried = MarginRoom.parse(Api.obj(MarginRoom.query(app.account, symbol.trim(), side, qty))); null }
                    }
                    ActionResult(act)
                    val t = tried; val a = t?.after; val o = t?.order
                    if (a != null && o != null) {
                        Spacer(Modifier.height(10.dp))
                        Meter(a)
                        Stats(listOf(
                            "Order value" to "${MarginRoom.usd(o.value)} at ${MarginRoom.usd(o.price)}",
                            "Room after" to "${MarginRoom.usd(a.room)} (${if (a.room - d.now.room >= 0) "+" else "−"}${Fmt.money(kotlin.math.abs(a.room - d.now.room))})",
                            "Borrowed after" to MarginRoom.usd(a.loan),
                        ))
                        Text("Assumes ${Math.round(o.rate * 100)}% is required for ${o.symbol}." + if (o.leveraged) " " + Xray.LEVERAGED_NOTE else "",
                            style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
                    }
                }
                Section("What the rule means", modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    for ((k, v) in d.rules) Text("$k: $v", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 3.dp))
                }
                Text((if (d.estimated) "This account's broker does not send its requirement here, so it is an estimate. " else "") +
                    "The lowest room is the lowest seen while you had a page like this open. Your broker's own figure always decides.",
                    style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp))
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

@Composable
private fun Meter(m: MarginRoom.Room) {
    val tone = when (m.level) { "ok" -> Pal.up; "watch" -> Color(0xFFF59E0B); else -> Pal.down }
    val word = MarginRoom.LEVELS[m.level] ?: m.level
    Box(Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(5.dp)).background(Pal.card).semantics { contentDescription = "$word: ${m.usedPct}% of your equity is required" }) {
        Box(Modifier.fillMaxHeight().fillMaxWidth((m.usedPct.coerceIn(0, 100)) / 100f).background(tone))
    }
    Text("$word · ${m.usedPct}% of your equity is required", style = MaterialTheme.typography.titleSmall, color = tone, modifier = Modifier.padding(top = 6.dp))
}
