@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject

// ---------------- the active trading desk (GET /api/active) ----------------

object Desk {
    data class Mover(val symbol: String, val price: Double?, val pct: Double?)
    data class Pos(val symbol: String, val qty: Double?, val value: Double?, val pnl: Double?, val pnlPct: Double?)
    data class Engine(val id: String, val name: String, val on: Boolean, val account: String, val href: String)
    data class View(
        val session: String, val state: String, val killed: Boolean, val equity: Double?, val cash: Double?, val buyingPower: Double?, val dayBuyingPower: Double?,
        val today: Double?, val todayPct: Double?, val positions: List<Pos>, val gainers: List<Mover>, val losers: List<Mover>, val engines: List<Engine>, val note: String,
    )

    private fun movers(a: JSONArray?) = a?.objects().orEmpty().map { Mover(it.optString("symbol"), it.num("price"), it.num("pct")) }

    fun parse(o: JSONObject): View {
        val s = o.optJSONObject("session") ?: JSONObject()
        val m = o.optJSONObject("money") ?: JSONObject()
        val mv = o.optJSONObject("movers")
        return View(
            Briefing.lines(o, null, false).firstOrNull()?.let { "${it.title} · ${it.body}" } ?: s.optString("label"), s.optString("state"), o.optBoolean("killed"),
            m.num("equity"), m.num("cash"), m.num("buyingPower"), m.num("dayBuyingPower"), m.num("today"), m.num("todayPct"),
            o.optJSONArray("positions")?.objects().orEmpty().map { Pos(it.optString("symbol"), it.num("qty"), it.num("value"), it.num("pnl"), it.num("pnlPct")) },
            movers(mv?.optJSONArray("gainers")), movers(mv?.optJSONArray("losers")),
            o.optJSONArray("engines")?.objects().orEmpty().map { Engine(it.optString("id"), it.optString("name"), it.optBoolean("on"), it.optString("account", "paper"), it.optString("href")) },
            o.optString("note"),
        )
    }
}

@Composable
fun DeskScreen() {
    val app = LocalApp.current
    val open = web()
    val d = rememberLoaded("desk", app.account, app.version, everyMs = 20_000) { Desk.parse(Api.obj("/active?account=${app.account}")) }
    val act = rememberAction()
    var askKill by remember { mutableStateOf<Boolean?>(null) }
    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { BackHeader("Active desk") { app.back() } }
            val v = d.data
            when {
                v == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(6) } }
                v == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                else -> {
                    item {
                        Glass(Modifier.padding(horizontal = 20.dp).fillMaxWidth()) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Box(Modifier.size(10.dp).clip(CircleShape).background(if (v.state == "open") Pal.up else Pal.muted))
                                Spacer(Modifier.width(10.dp))
                                Text(v.session, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                                Tag(app.accountName, if (app.live) Pal.live else Pal.paper)
                            }
                            Spacer(Modifier.height(12.dp))
                            Text(if (app.hide) "••••" else Fmt.money(v.equity), style = MaterialTheme.typography.headlineMedium.merge(Num))
                            if (!app.hide && v.today != null) Text("${Fmt.signed(v.today)} today ${Fmt.pct(v.todayPct)}", style = MaterialTheme.typography.bodyMedium.merge(Num), color = if (v.today >= 0) Pal.up else Pal.down)
                            if (!app.hide) FlowRow(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), maxItemsInEachRow = 2) {
                                MiniStat("Cash", Fmt.money(v.cash), Modifier.weight(1f))
                                MiniStat("Buying power", Fmt.money(v.buyingPower), Modifier.weight(1f))
                                v.dayBuyingPower?.let { MiniStat("Day-trading buying power", Fmt.money(it), Modifier.weight(1f)) }
                            }
                        }
                    }
                    item {
                        Section("Kill switch", if (v.killed) "On: every automation is stopped and no new orders go out. Selling by hand still works on your brokerage." else "Stops every automation at once and cancels open orders at Alpaca.", Modifier.padding(horizontal = 20.dp)) {
                            if (v.killed) SoftButton("Turn the kill switch off", Modifier.fillMaxWidth(), enabled = !act.busy) { askKill = false }
                            else GradientButton("Stop everything now", Modifier.fillMaxWidth(), enabled = !act.busy, brush = androidx.compose.ui.graphics.SolidColor(Pal.down)) { askKill = true }
                            ActionResult(act, Modifier.padding(top = 8.dp))
                        }
                    }
                    item {
                        Section("Automatic engines", modifier = Modifier.padding(horizontal = 20.dp)) {
                            for (e in v.engines) Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).pressable(scaleTo = 0.98f, label = e.name) { open("/app#/${e.href}") }.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(e.name, style = MaterialTheme.typography.titleSmall)
                                    Text(if (e.on) "On · ${if (e.account == "paper") "Paper" else e.account}" else "Off", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                }
                                Tag(if (e.on) "On" else "Off", if (e.on) Pal.up else Pal.muted)
                            }
                            SoftButton("Pause automation on chosen days", Modifier.fillMaxWidth().padding(top = 6.dp)) { app.open(Screen.Pause) }
                        }
                    }
                    if (v.positions.isNotEmpty()) item {
                        Section("Open positions", modifier = Modifier.padding(horizontal = 20.dp)) {
                            for (p in v.positions) Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).pressable(scaleTo = 0.98f, label = p.symbol) { app.asset(p.symbol) }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                                TickerBadge(p.symbol, 34.dp)
                                Spacer(Modifier.width(10.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(p.symbol, style = MaterialTheme.typography.titleSmall)
                                    if (!app.hide) Text("${Fmt.qty(p.qty)} · ${Fmt.money(p.value)}", style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted)
                                }
                                Column(horizontalAlignment = Alignment.End) {
                                    if (!app.hide) Text(Fmt.signed(p.pnl), style = MaterialTheme.typography.titleSmall.merge(Num), color = if ((p.pnl ?: 0.0) >= 0) Pal.up else Pal.down)
                                    Text(Fmt.pct(p.pnlPct), style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted)
                                }
                                Spacer(Modifier.width(8.dp))
                                SoftButton("Sell", tint = Pal.down) { app.trade(p.symbol, "sell") }
                            }
                        }
                    }
                    if (v.gainers.isNotEmpty() || v.losers.isNotEmpty()) item {
                        Section("Biggest movers today", "Not a recommendation: a list of what moved most.", Modifier.padding(horizontal = 20.dp)) {
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                Column(Modifier.weight(1f)) { for (m in v.gainers.take(5)) MoverRow(m) { app.asset(m.symbol) } }
                                Column(Modifier.weight(1f)) { for (m in v.losers.take(5)) MoverRow(m) { app.asset(m.symbol) } }
                            }
                        }
                    }
                    item { Text(v.note, style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp)) }
                }
            }
            item { Spacer(Modifier.padding(bottom = 24.dp)) }
        }
    }
    askKill?.let { on ->
        AlertDialog(
            onDismissRequest = { askKill = null },
            title = { Text(if (on) "Stop everything?" else "Turn the kill switch off?") },
            text = { Text(if (on) "Every automation stops and open orders at Alpaca are cancelled. Positions you hold stay as they are." else "Automations you turned on start again on their next run.") },
            confirmButton = {
                TextButton(onClick = {
                    askKill = null
                    act.run { Api.post("/risk/kill", JSONObject().put("on", on)); app.version++; if (on) "Kill switch on." else "Kill switch off." }
                }) { Text(if (on) "Stop everything" else "Turn off", color = if (on) Pal.down else MaterialTheme.colorScheme.primary) }
            },
            dismissButton = { TextButton(onClick = { askKill = null }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun MiniStat(label: String, value: String, modifier: Modifier = Modifier) {
    Column(modifier.clip(RoundedCornerShape(16.dp)).background(Pal.cardHi).padding(12.dp)) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = Pal.muted, maxLines = 1)
        Text(value, style = MaterialTheme.typography.titleSmall.merge(Num))
    }
}

@Composable
private fun MoverRow(m: Desk.Mover, onOpen: () -> Unit) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).pressable(scaleTo = 0.97f, label = m.symbol, onClick = onOpen).padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(m.symbol, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f), maxLines = 1)
        Text(Fmt.pct(m.pct), style = MaterialTheme.typography.labelLarge.merge(Num), color = if ((m.pct ?: 0.0) >= 0) Pal.up else Pal.down)
    }
}

// ---------------- the margin center (GET /api/invest/margin) ----------------

object Margin {
    data class Pos(val symbol: String, val qty: Double?, val value: Double?, val callPrice: Double?)
    data class View(
        val equity: Double?, val cash: Double?, val long: Double?, val short: Double?, val loan: Double?, val maintenance: Double?, val cushion: Double?, val cushionPct: Double?,
        val margin: Boolean, val shorting: Boolean, val note: String, val multiplier: Double?, val buyingPower: Double?, val positions: List<Pos>, val rules: List<Pair<String, String>>,
    )

    fun parse(o: JSONObject): View {
        val q = o.optJSONObject("qualifies") ?: JSONObject()
        val b = o.optJSONObject("broker")
        return View(
            o.num("equity"), o.num("cash"), o.num("long"), o.num("short"), o.num("loan"), o.num("maintenance"), o.num("cushion"), o.num("cushionPct"),
            q.optBoolean("margin"), q.optBoolean("shorting"), q.optString("note"), b?.num("multiplier"), b?.num("buyingPower"),
            o.optJSONArray("positions")?.objects().orEmpty().map { Pos(it.optString("symbol"), it.num("qty"), it.num("value"), it.num("callPrice")) },
            o.optJSONObject("rules")?.optJSONArray("explain")?.let { a -> (0 until a.length()).mapNotNull { i -> a.optJSONArray(i)?.let { it.optString(0) to it.optString(1) } } }.orEmpty(),
        )
    }

    /** How much room is left above the maintenance line, in words: never a forecast. */
    fun cushion(v: View): Pair<String, String> = when {
        (v.loan ?: 0.0) <= 0 && (v.short ?: 0.0) <= 0 -> "No borrowing" to "Nothing is borrowed, so there is no margin call to watch for."
        (v.cushionPct ?: 100.0) < 10 -> "Close to a margin call" to "Equity is near the maintenance requirement. A small drop could bring a call."
        (v.cushionPct ?: 100.0) < 25 -> "Thin cushion" to "There is some room above the maintenance requirement, but not much."
        else -> "Comfortable" to "Equity is well above the maintenance requirement."
    }
}

@Composable
fun MarginScreen() {
    val app = LocalApp.current
    val d = rememberLoaded("margin", app.account, app.version) { Margin.parse(Api.obj("/invest/margin?account=${app.account}")) }
    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { BackHeader("Margin center") { app.back() } }
            val v = d.data
            when {
                v == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(5) } }
                v == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                else -> {
                    item {
                        val (word, why) = Margin.cushion(v)
                        val tone = when { word.startsWith("Close") -> Pal.down; word.startsWith("Thin") -> Color(0xFFF59E0B); else -> Pal.up }
                        Glass(Modifier.padding(horizontal = 20.dp).fillMaxWidth()) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(app.accountName, style = MaterialTheme.typography.labelLarge, color = Pal.muted, modifier = Modifier.weight(1f))
                                Tag(word, tone)
                            }
                            Text(why, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 8.dp))
                            if (!app.hide) FlowRow(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp), maxItemsInEachRow = 2) {
                                MiniStat("Equity", Fmt.money(v.equity), Modifier.weight(1f))
                                MiniStat("Borrowed", Fmt.money(v.loan), Modifier.weight(1f))
                                MiniStat("Maintenance needed", Fmt.money(v.maintenance), Modifier.weight(1f))
                                MiniStat("Cushion", "${Fmt.money(v.cushion)}${v.cushionPct?.let { " (${it.toInt()}%)" } ?: ""}", Modifier.weight(1f))
                                v.buyingPower?.let { MiniStat("Buying power", Fmt.money(it), Modifier.weight(1f)) }
                                v.multiplier?.let { MiniStat("Multiplier", "${Fmt.qty(it)}x", Modifier.weight(1f)) }
                            }
                        }
                    }
                    item {
                        Section("What this account qualifies for", v.note.ifBlank { null }, Modifier.padding(horizontal = 20.dp)) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Tag(if (v.margin) "Margin: yes" else "Margin: no", if (v.margin) Pal.up else Pal.muted)
                                Tag(if (v.shorting) "Short selling: yes" else "Short selling: no", if (v.shorting) Pal.up else Pal.muted)
                            }
                        }
                    }
                    val calls = v.positions.filter { it.callPrice != null }
                    if (calls.isNotEmpty()) item {
                        Section("Margin-call prices", "The price at which each position, with its share of the loan, would reach the 30% house requirement. An estimate: your broker's numbers decide.", Modifier.padding(horizontal = 20.dp)) {
                            for (p in calls) Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(p.symbol, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                                Text("below ${Fmt.price(p.callPrice)}", style = MaterialTheme.typography.bodyMedium.merge(Num), color = Pal.down)
                            }
                        }
                    }
                    item {
                        Section("The rules in plain words", modifier = Modifier.padding(horizontal = 20.dp)) {
                            for ((t, b) in v.rules) Column(Modifier.padding(vertical = 6.dp)) {
                                Text(t, style = MaterialTheme.typography.titleSmall)
                                Text(b, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                            }
                        }
                    }
                }
            }
            item { Spacer(Modifier.padding(bottom = 24.dp)) }
        }
    }
}

// ---------------- pause automation on chosen days (GET/PUT /api/risk/pause) ----------------

object Pause {
    data class Range(val from: String, val to: String, val note: String)
    data class Upcoming(val from: String, val to: String, val why: String)
    data class View(val dates: List<Range>, val fomc: Boolean, val earnings: String, val today: String?, val next: List<Upcoming>, val earningsReady: Boolean, val max: Int)

    val EARNINGS = listOf("off", "stock", "all")
    fun earningsLabel(e: String) = when (e) { "stock" -> "That stock"; "all" -> "Everything"; else -> "Off" }
    fun earningsAbout(e: String) = when (e) {
        "stock" -> "On the day a stock you hold reports earnings, automations don't trade that stock."
        "all" -> "On the day any stock you hold reports earnings, no automation opens anything new."
        else -> "Earnings days don't pause anything."
    }
    private val DAY = Regex("^\\d{4}-\\d{2}-\\d{2}$")
    fun validDay(s: String) = DAY.matches(s.trim()) && runCatching { java.time.LocalDate.parse(s.trim()) }.isSuccess

    fun parse(o: JSONObject): View {
        val s = o.optJSONObject("settings") ?: JSONObject()
        return View(
            s.optJSONArray("dates")?.objects().orEmpty().map { Range(it.optString("from"), it.optString("to"), it.optString("note")) },
            s.optBoolean("fomc"), s.optString("earnings", "off"),
            o.optString("today").takeIf { it.isNotBlank() && it != "null" },
            o.optJSONArray("next")?.objects().orEmpty().map { Upcoming(it.optString("from"), it.optString("to"), it.optString("why")) },
            o.optBoolean("earningsReady"), o.optInt("max", 30),
        )
    }

    /** The whole setting: PUT replaces it, so all three fields always go together. */
    fun body(dates: List<Range>, fomc: Boolean, earnings: String): JSONObject = JSONObject()
        .put("dates", JSONArray(dates.map { JSONObject().put("from", it.from).put("to", it.to.ifBlank { it.from }).put("note", it.note) }))
        .put("fomc", fomc).put("earnings", earnings)

    fun span(from: String, to: String) = if (to.isBlank() || to == from) from else "$from to $to"
}

@Composable
fun PauseScreen() {
    val app = LocalApp.current
    val d = rememberLoaded("pause", app.version) { Pause.parse(Api.obj("/risk/pause")) }
    val act = rememberAction()
    val dates = remember { mutableStateListOf<Pause.Range>() }
    var fomc by remember { mutableStateOf(false) }
    var earnings by remember { mutableStateOf("off") }
    var from by remember { mutableStateOf("") }
    var to by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    LaunchedEffect(d.data) { d.data?.let { v -> dates.clear(); dates.addAll(v.dates); fomc = v.fomc; earnings = v.earnings } }
    fun save() = act.run { Api.call("PUT", "/risk/pause", Pause.body(dates, fomc, earnings)); d.refresh(); "Saved." }
    LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { BackHeader("Pause automation") { app.back() } }
        val v = d.data
        when {
            v == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(4) } }
            v == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
            else -> {
                item {
                    Text("On a paused day, strategies, bots and scheduled orders open nothing new. Closing sells still run, and orders you place yourself are never blocked.",
                        style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp))
                }
                v.today?.let { item { Banner("Paused today: $it.", Color(0xFFF59E0B), Modifier.padding(horizontal = 20.dp)) } }
                item {
                    Section("Federal Reserve decision days", "Rates news can move the whole market in minutes.", Modifier.padding(horizontal = 20.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Pause on Fed days", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
                            Switch(fomc, { fomc = it; save() }, enabled = !act.busy)
                        }
                    }
                }
                item {
                    Section("Earnings days", if (v.earningsReady) Pause.earningsAbout(earnings) else "The earnings calendar isn't connected yet, so this has no effect for now.", Modifier.padding(horizontal = 20.dp)) {
                        Segmented(Pause.EARNINGS, earnings, { Pause.earningsLabel(it) }) { if (it != earnings && !act.busy) { earnings = it; save() } }
                    }
                }
                item {
                    Section("Your dates", "Up to ${v.max}. Holidays, travel, or a day you'd rather sit out.", Modifier.padding(horizontal = 20.dp)) {
                        for (r in dates.toList()) Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(Pause.span(r.from, r.to), style = MaterialTheme.typography.titleSmall.merge(Num))
                                if (r.note.isNotBlank()) Text(r.note, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                            }
                            TextButton(enabled = !act.busy, onClick = { dates.remove(r); save() }) { Text("Remove", color = Pal.down) }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Input(from, { from = it }, "First day", Modifier.weight(1f), hint = "2027-01-15")
                            Input(to, { to = it }, "Last day", Modifier.weight(1f), hint = "optional")
                        }
                        Input(note, { note = it }, "Note", Modifier.padding(top = 8.dp), hint = "Vacation")
                        val ok = Pause.validDay(from) && (to.isBlank() || (Pause.validDay(to) && to.trim() >= from.trim()))
                        GradientButton("Add dates", Modifier.fillMaxWidth().padding(top = 10.dp), enabled = ok && !act.busy && dates.size < v.max) {
                            dates.add(Pause.Range(from.trim(), to.trim().ifBlank { from.trim() }, note.trim())); from = ""; to = ""; note = ""; save()
                        }
                        ActionResult(act, Modifier.padding(top = 8.dp))
                    }
                }
                if (v.next.isNotEmpty()) item {
                    Section("Coming up", modifier = Modifier.padding(horizontal = 20.dp)) {
                        for (n in v.next) Row(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                            Text(Pause.span(n.from, n.to), style = MaterialTheme.typography.bodyMedium.merge(Num), modifier = Modifier.width(150.dp))
                            Text(n.why, style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
                        }
                    }
                }
            }
        }
        item { Spacer(Modifier.padding(bottom = 24.dp)) }
    }
}
