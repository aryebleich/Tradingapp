@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import java.util.Locale

/** A position of today's trio run. */
data class TrioPosition(
    val symbol: String, val lev: Double, val qty: Double, val entry: Double?, val now: Double?, val stop: Double?, val status: String, val pnl: Double?,
)

object Lev {
    fun positions(today: JSONObject?): List<TrioPosition> = today?.optJSONArray("positions")?.objects()?.map {
        val open = it.optString("status") == "open"
        TrioPosition(
            it.optString("symbol"), it.optDouble("lev", 3.0), it.optDouble("qty"), it.num("entry"),
            if (open) it.num("last") ?: it.num("entry") else it.num("exit"), if (open) it.num("stop") else null, it.optString("status"), it.num("pnl"),
        )
    }.orEmpty()

    fun status(s: String) = when (s) { "open" -> "Open"; "stopped" -> "Stopped out"; "closed" -> "Closed 3:30"; "unfilled" -> "Did not fill"; else -> s }

    fun phase(p: String?) = when (p) { "bought" -> "Running"; "closed" -> "Finished for today"; else -> "Waiting for 9:35 AM" }

    fun r(v: Double?) = if (v == null || v.isNaN()) "-" else String.format(Locale.US, "%+.2f R", v)
    fun pct(v: Double?) = if (v == null || v.isNaN()) "-" else String.format(Locale.US, "%.0f%%", v)

    /** The breakout's state today in a few words. */
    fun orbState(s: JSONObject?): String = when {
        s == null -> "Nothing yet today."
        s.optString("halted").isNotBlank() && s.optString("halted") != "null" -> "Stopped for today: ${s.optString("halted")}"
        s.optJSONObject("pos") != null -> s.optJSONObject("pos")!!.let { "In ${it.optDouble("qty").toInt()} ${it.optString("symbol")} at ${Fmt.price(it.num("entry"))}, stop ${Fmt.price(it.num("stop"))}" }
        s.optJSONObject("sel") != null -> "Watching ${s.optJSONObject("sel")!!.optString("etf")} for a breakout"
        else -> "Phase: ${s.optString("phase").ifBlank { "waiting" }}"
    }
}

/** Asks for the account password before a real-money switch, as the website does. */
@Composable
fun PasswordConfirm(title: String, body: String, ok: String, onDismiss: () -> Unit, onConfirm: (String) -> Unit) {
    var pw by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = { Column(verticalArrangement = Arrangement.spacedBy(10.dp)) { Text(body, style = MaterialTheme.typography.bodyMedium); Input(pw, { pw = it }, "Your password", secret = true, hint = "Leave empty if you sign in with Google only") } },
        confirmButton = { TextButton(onClick = { onConfirm(pw) }) { Text(ok, color = Pal.live) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

private fun secure(pw: String, o: JSONObject = JSONObject()) = o.put("password", pw).put("confirm", pw)

/** The leveraged ETF trio: three leveraged ETFs a day with a trailing stop, closed by 3:30 PM. Paper by default. */
@Composable
fun LevTrioScreen() {
    val app = LocalApp.current
    val d = rememberLoaded("levtrio", app.version, everyMs = 30_000) { Api.obj("/levtrio") }
    val act = rememberAction()
    var ask by remember { mutableStateOf<String?>(null) }
    var preview by remember { mutableStateOf<JSONObject?>(null) }
    val x = d.data
    PullToRefreshBox(isRefreshing = d.busy && x != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
            BackHeader("Leveraged ETF trio") { app.back() }
            Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                when {
                    x == null && d.error == null -> SkeletonRows(6)
                    x == null -> Problem(d.error ?: "", d::refresh)
                    else -> {
                        val cfg = x.optJSONObject("config") ?: JSONObject()
                        val today = x.optJSONObject("today")
                        val rules = x.optJSONObject("rules") ?: JSONObject()
                        val paper = x.optString("account") == "paper"
                        Banner("High risk. " + x.optString("risk"), Pal.warn)
                        Glass(Modifier.fillMaxWidth()) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text("Run it every trading day", style = MaterialTheme.typography.titleMedium)
                                    Text(if (paper) "Paper account (practice money)" else "Real money on ${x.optString("account")}", style = MaterialTheme.typography.bodySmall, color = if (paper) Pal.muted else Pal.live)
                                }
                                Switch(cfg.optBoolean("enabled"), { on -> act.run { Api.call("PUT", "/levtrio", JSONObject().put("enabled", on).put("trailPct", cfg.optInt("trailPct", 7))); d.refresh(); if (on) "On: it runs at 9:35 AM New York time." else "Off." } })
                            }
                            Spacer(Modifier.height(12.dp))
                            Text("Trailing stop", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
                            Segmented(listOf(5, 7, 10), cfg.optInt("trailPct", 7), { "$it%" }) { v -> act.run { Api.call("PUT", "/levtrio", JSONObject().put("enabled", cfg.optBoolean("enabled")).put("trailPct", v)); d.refresh(); "Trailing stop $v%." } }
                            if (!paper) SoftButton("Switch back to paper", Modifier.padding(top = 10.dp)) { act.run { Api.call("PUT", "/levtrio", JSONObject().put("account", "paper")); d.refresh(); "Back on paper." } }
                            ActionResult(act)
                        }
                        Section("How it works") {
                            for (t in listOf(
                                "At ${rules.optString("buyAt")} AM it picks ${rules.optInt("picks", 3)} leveraged ETFs: up on the day, above VWAP, liquid, scored by dollar volume, move and volume pace. One fund an index at most.",
                                "Each position has a ${rules.optInt("trailPct", 7)}% trailing stop from its highest price, watched every minute.",
                                "A stopped fund is out for the day and is replaced by a different one, with no margin. No replacements after ${rules.optString("lastBuy")}.",
                                "At ${rules.optString("sellAt")} (3:30 PM) everything is closed.",
                            )) Text("• $t", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 3.dp))
                        }
                        Section("Today", "${Lev.phase(today?.optString("phase"))} on the ${if (today?.optString("account", "paper") == "paper") "paper" else "real"} account.") {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                SoftButton("Pick and buy now", Modifier.weight(1f), enabled = today == null || today.optString("phase") == "idle") { ask = "run" }
                                SoftButton("Close all", Modifier.weight(1f), tint = Pal.down, enabled = today?.optString("phase") == "bought") { ask = "close" }
                            }
                            SoftButton("Preview today's picks", Modifier.fillMaxWidth().padding(top = 8.dp)) { act.run { preview = Api.obj("/levtrio/preview"); null } }
                            preview?.let { p ->
                                val picks = p.optJSONArray("picks")?.objects().orEmpty()
                                if (picks.isEmpty()) Text("No fund passes the checks right now.", color = Pal.muted, modifier = Modifier.padding(top = 8.dp))
                                for (k in picks) ListRow(k.optString("symbol"), "${k.optDouble("lev").toInt()}× ${k.optString("u")} · ${k.optString("why")}", symbol = k.optString("symbol"))
                                Text(if (p.optString("session") == "open") "From the market right now." else "The market is closed: from the last session.", style = MaterialTheme.typography.bodySmall, color = Pal.faint)
                            }
                            val banned = today?.optJSONArray("banned")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
                            if (banned.isNotEmpty()) Text("Out for today: ${banned.joinToString()}", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 8.dp))
                            for (p in Lev.positions(today)) ListRow(
                                "${p.symbol} · ${p.lev.toInt()}×", "${p.qty.toInt()} at ${Fmt.price(p.entry)} · now ${Fmt.price(p.now)}" + (p.stop?.let { " · stop ${Fmt.price(it)}" } ?: ""),
                                symbol = p.symbol, onClick = { app.asset(p.symbol) },
                            ) {
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(Lev.status(p.status), style = MaterialTheme.typography.labelMedium, color = if (p.status == "open") Pal.up else Pal.muted)
                                    p.pnl?.let { Text(Fmt.signed(it), style = MaterialTheme.typography.bodyMedium.merge(Num), color = if (it >= 0) Pal.up else Pal.down) }
                                }
                            }
                            val log = today?.optJSONArray("log")?.objects().orEmpty().takeLast(8).reversed()
                            for (l in log) Text("${Fmt.ago(Parse.time(l.optString("at")))} · ${l.optString("msg")}", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 4.dp))
                        }
                        if (x.optBoolean("gate") && paper) LiveTrio(x, d::refresh)
                        val past = x.optJSONArray("past")?.objects().orEmpty()
                        if (past.isNotEmpty()) Section("Past days", "Before fees and taxes. Past results don't predict future results.") {
                            for (p in past.take(15)) Row(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
                                Column(Modifier.weight(1f)) {
                                    Text(p.optString("day"), style = MaterialTheme.typography.titleSmall)
                                    Text((if (p.optString("account") == "paper") "Paper · " else "Real · ") + p.optJSONArray("picks")?.objects().orEmpty().joinToString { it.optString("symbol") + if (it.optString("status") == "stopped") " (stop)" else "" },
                                        style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                }
                                val v = p.optDouble("pnl")
                                Text(Fmt.signed(v), style = MaterialTheme.typography.titleSmall.merge(Num), color = if (v >= 0) Pal.up else Pal.down)
                            }
                        }
                        Spacer(Modifier.height(24.dp))
                    }
                }
            }
        }
    }
    when (ask) {
        "run" -> AlertDialog(
            onDismissRequest = { ask = null },
            title = { Text("Buy three leveraged ETFs now?") },
            text = { Text("On the ${if (x?.optString("account") == "paper") "paper" else "REAL-MONEY"} account. They close at 3:30 PM or at their trailing stop.") },
            confirmButton = { TextButton(onClick = { ask = null; act.run { Api.post("/levtrio/run", JSONObject()); d.refresh(); app.version++; "Bought." } }) { Text("Buy now") } },
            dismissButton = { TextButton(onClick = { ask = null }) { Text("Cancel") } },
        )
        "close" -> AlertDialog(
            onDismissRequest = { ask = null },
            title = { Text("Close every position from today's run?") },
            text = { Text("Each stop is cancelled first, then the position is sold.") },
            confirmButton = { TextButton(onClick = { ask = null; act.run { Api.post("/levtrio/close", JSONObject()); d.refresh(); app.version++; "Closed." } }) { Text("Close all", color = Pal.down) } },
            dismissButton = { TextButton(onClick = { ask = null }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun LiveTrio(x: JSONObject, reload: () -> Unit) {
    val days = x.optInt("paperDays"); val need = x.optInt("paperNeeded", 1).coerceAtLeast(1)
    val accounts = x.optJSONArray("accounts")?.objects().orEmpty()
    var acc by rememberSaveable { mutableStateOf(accounts.firstOrNull()?.optString("id") ?: "") }
    var ok by remember { mutableStateOf(false) }
    var confirm by remember { mutableStateOf(false) }
    val act = rememberAction()
    Section("Real money", "Real accounts open after $need finished paper days, so you see how the rules behave first.") {
        Text("$days of $need done", style = MaterialTheme.typography.titleSmall)
        LinearProgressIndicator(progress = { (days.toFloat() / need).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp))
        if (days >= need) {
            if (accounts.isEmpty()) Text("Connect a brokerage account first (Account → Brokerages & accounts).", color = Pal.muted)
            else {
                Segmented(accounts.map { it.optString("id") }, acc, { id -> accounts.first { it.optString("id") == id }.let { it.optString("name").take(14) + if (it.optBoolean("live")) "" else " (paper)" } }) { acc = it }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(ok, { ok = it })
                    Text("I understand leveraged ETFs can lose a lot in one day, a gap can sell below the stop, and real money is at risk.", style = MaterialTheme.typography.bodySmall)
                }
                GradientButton("Use this account", Modifier.fillMaxWidth(), enabled = ok && acc.isNotBlank(), busy = act.busy) { confirm = true }
                ActionResult(act)
            }
        }
    }
    if (confirm) PasswordConfirm(
        "Run the trio with real money?", "From the next trading day it buys three leveraged ETFs at 9:35 AM with all the cash and sells them by 3:30 PM. You can switch back to paper at any time.",
        "Use real money", { confirm = false },
    ) { pw -> confirm = false; act.run { Api.post("/levtrio/live", secure(pw, JSONObject().put("account", acc))); reload(); "Real money is on from the next trading day." } }
}

/** The leveraged ETF opening breakout: at most one trade a day on 3x index funds, sold by 3:00 PM. */
@Composable
fun LevOrbScreen() {
    val app = LocalApp.current
    val d = rememberLoaded("levorb", app.version, everyMs = 30_000) { Api.obj("/levorb") }
    val open = web()
    val live = rememberLoaded("levorblive", app.version) { Api.obj("/levorb/live") }
    val act = rememberAction()
    var kill by remember { mutableStateOf(false) }
    var turnOn by remember { mutableStateOf(false) }
    val x = d.data
    PullToRefreshBox(isRefreshing = d.busy && x != null, onRefresh = { d.refresh(); live.refresh() }, modifier = Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
            BackHeader("Leveraged breakout") { app.back() }
            Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                when {
                    x == null && d.error == null -> SkeletonRows(6)
                    x == null -> Problem(d.error ?: "", d::refresh)
                    else -> {
                        val cfg = x.optJSONObject("config") ?: JSONObject()
                        val st = x.optJSONObject("stats") ?: JSONObject()
                        val isLive = cfg.optString("mode") == "live" && cfg.optBoolean("liveConfirmed")
                        val trades = st.optInt("trades")
                        if (isLive) Banner("Live: real money on ${cfg.optString("account")}", Pal.live)
                        Banner("High risk. " + x.optString("riskNote"), Pal.warn)
                        Glass(Modifier.fillMaxWidth()) {
                            Stats(listOf(
                                "Trades" to "$trades", "Win rate" to if (trades > 0) Lev.pct(st.num("winRate")) else "-",
                                "Expectancy" to if (trades > 0) Lev.r(st.num("expectancyR")) else "-", "P&L" to if (trades > 0) Fmt.signed(st.optDouble("pnl")) else "-",
                            ))
                        }
                        Glass(Modifier.fillMaxWidth()) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text("Run it every trading day", style = MaterialTheme.typography.titleMedium)
                                    Text("From 9:15 New York time on your ${if (isLive) "live" else "paper"} account", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                }
                                Switch(cfg.optBoolean("enabled"), { on -> act.run { Api.call("PUT", "/levorb/config", JSONObject().put("config", JSONObject(cfg.toString()).put("enabled", on))); d.refresh(); if (on) "On." else "Off." } })
                            }
                            SoftButton("Kill switch", Modifier.fillMaxWidth().padding(top = 10.dp), tint = Pal.down) { kill = true }
                            ActionResult(act)
                        }
                        val today = x.optJSONObject("today")
                        val state = today?.optJSONObject("state")
                        Section("Today", if (today?.optBoolean("tradingDay", true) == false) "Not a trading day." else null) {
                            Text(Lev.orbState(state), style = MaterialTheme.typography.titleSmall)
                            state?.optJSONObject("or")?.let { Text("Opening range ${Fmt.price(it.num("l"))} – ${Fmt.price(it.num("h"))}", style = MaterialTheme.typography.bodySmall, color = Pal.muted) }
                            for (t in state?.optJSONArray("trades")?.objects().orEmpty()) Text("${t.optString("reason")} · ${Lev.r(t.num("R"))} · ${Fmt.signed(t.optDouble("pnl"))}", style = MaterialTheme.typography.bodySmall)
                            for (l in state?.optJSONArray("log")?.objects().orEmpty().takeLast(8).reversed()) Text("${l.optString("m")} · ${l.optString("msg")}", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 3.dp))
                        }
                        LiveOrb(live, onTurnOn = { turnOn = true }) { act.run { Api.post("/levorb/live/off", JSONObject()); live.refresh(); d.refresh(); "Back on paper." } }
                        val journal = x.optJSONArray("journal")?.objects().orEmpty()
                        Section("Journal", "One row a trade, and a row for each day without one, with the reason.") {
                            if (journal.isEmpty()) Text("Nothing yet.", color = Pal.muted)
                            for (j in journal.take(20)) Row(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
                                Column(Modifier.weight(1f)) {
                                    Text("${j.optString("day")} · ${j.optString("etf").takeIf { it.isNotBlank() && it != "null" } ?: "no trade"}", style = MaterialTheme.typography.titleSmall)
                                    Text(j.optString("exit_reason").takeIf { it.isNotBlank() && it != "null" } ?: j.optString("why"), style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 2)
                                }
                                j.num("r")?.let { Text(Lev.r(it), style = MaterialTheme.typography.titleSmall.merge(Num), color = if (it >= 0) Pal.up else Pal.down) }
                            }
                        }
                        SoftButton("Settings, backtest and scanner (website)", Modifier.fillMaxWidth()) { open("/app#/levorb?tab=settings&web=1") }
                        Text(x.optString("note"), style = MaterialTheme.typography.bodySmall, color = Pal.faint)
                        Spacer(Modifier.height(24.dp))
                    }
                }
            }
        }
    }
    if (kill) AlertDialog(
        onDismissRequest = { kill = false },
        title = { Text("Use the kill switch?") },
        text = { Text("Every order is cancelled, the position is sold at market and the strategy is turned off (live goes back to paper).") },
        confirmButton = { TextButton(onClick = { kill = false; act.run { val r = Api.post("/levorb/kill", JSONObject()); d.refresh(); live.refresh(); app.version++; if (r.optBoolean("flat")) "Done: flat and off." else "Sell sent; check Positions." } }) { Text("Kill switch", color = Pal.down) } },
        dismissButton = { TextButton(onClick = { kill = false }) { Text("Cancel") } },
    )
    if (turnOn) LiveOrbDialog(live.data, { turnOn = false }) { body -> turnOn = false; act.run { Api.post("/levorb/live/on", body); live.refresh(); d.refresh(); "Live settings saved." } }
}

@Composable
private fun LiveOrb(live: Loaded<JSONObject>, onTurnOn: () -> Unit, onOff: () -> Unit) {
    val l = live.data ?: return
    val on = l.optBoolean("on")
    Section(if (on) "Live on ${l.optString("account")}" else "Live is off: you are on paper",
        if (on) "Runs at ${l.optInt("scalePct")}% of the paper risk" + (l.num("capUsd")?.takeIf { it > 0 }?.let { ", at most ${Fmt.money(it)} a position" } ?: "") + "."
        else "Paper is the default. Real money takes an Alpaca account, your password and the site's switch.") {
        if (!l.optBoolean("gate")) Text("The site's real-money switch is off, so everything runs on paper.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        l.optJSONObject("acct")?.let { Text("Equity ${Fmt.money(it.num("equity"))} · cash ${Fmt.money(it.num("cash"))}", style = MaterialTheme.typography.bodySmall, color = Pal.muted) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
            SoftButton(if (on) "Change live" else "Turn on live", Modifier.weight(1f), enabled = l.optBoolean("gate") && (l.optJSONArray("accounts")?.length() ?: 0) > 0, onClick = onTurnOn)
            if (on) SoftButton("Back to paper", Modifier.weight(1f), onClick = onOff)
        }
    }
}

@Composable
private fun LiveOrbDialog(l: JSONObject?, onDismiss: () -> Unit, onSave: (JSONObject) -> Unit) {
    if (l == null) return
    val accounts = l.optJSONArray("accounts")?.objects().orEmpty()
    val scales = l.optJSONArray("scales")?.let { a -> (0 until a.length()).map { a.optInt(it) } }.orEmpty().ifEmpty { listOf(25, 50, 100) }
    var acc by remember { mutableStateOf(l.optString("pick").ifBlank { accounts.firstOrNull()?.optString("id") ?: "" }) }
    var scale by remember { mutableStateOf(l.optInt("scalePct", scales.first()).takeIf { it in scales } ?: scales.first()) }
    var cap by remember { mutableStateOf(l.optDouble("capUsd", 0.0).toInt().toString()) }
    var ok by remember { mutableStateOf(false) }
    var pw by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Trade the breakout with real money?") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Segmented(accounts.map { it.optString("id") }, acc, { id -> accounts.first { it.optString("id") == id }.let { it.optString("name").take(12) + if (it.optBoolean("live")) "" else " (paper)" } }) { acc = it }
                Text("Size: share of the paper risk", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
                Segmented(scales, scale, { "$it%" }) { scale = it }
                Input(cap, { cap = it.filter(Char::isDigit) }, "At most $ in one position (0 = no cap)", number = true)
                Text("${l.optInt("cost")} credits on each live day that buys.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(ok, { ok = it })
                    Text("I understand this trades 3x leveraged and inverse ETFs with real money, and a stop can fill far below its price.", style = MaterialTheme.typography.bodySmall)
                }
                Input(pw, { pw = it }, "Your password", secret = true)
            }
        },
        confirmButton = {
            TextButton(enabled = ok && acc.isNotBlank(), onClick = {
                onSave(secure(pw, JSONObject().put("account", acc).put("scalePct", scale).put("capUsd", cap.toIntOrNull() ?: 0).put("understood", true)))
            }) { Text("Use real money", color = Pal.live) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}
