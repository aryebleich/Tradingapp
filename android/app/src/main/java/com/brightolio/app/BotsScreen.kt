package com.brightolio.app

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.SmartToy
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/**
 * Bots and AI agents (MOBILE-32). Robinhood and Public now sell AI agents with trade approval on by default;
 * Brightolio already has both on the website, and this brings them to the app:
 *  - Approvals: orders that connected AI agents drafted and that wait for the member (GET /api/agent), each
 *    approved or rejected here (POST /api/agent/orders/:id/approve or reject); the server checks the plan,
 *    the boundaries, the risk controls and the kill switch again before anything is placed. A real-money
 *    order shows the real-money warning and asks once more. One switch stops every agent's orders (POST /api/agent/stop).
 *  - My bots: the member's AI bots (GET /api/aibots) with their kind, account, symbol and last run, switched on
 *    or off (PUT /api/aibots/:id); the server refuses real accounts the plan does not include. New bots and
 *    their backtests stay on the full page.
 */
object Bots {
    data class Pending(val id: Long, val agent: String, val account: String, val symbol: String, val side: String, val qty: Double?, val notional: Double?, val type: String, val limit: Double?, val est: Double?, val reason: String, val status: String, val at: Long) {
        val live: Boolean get() = account != "paper"
        /** "Buy 5 AAPL" / "Buy $200 of AAPL", with the limit price when there is one. */
        fun describe(): String {
            val what = when { qty != null && qty > 0 -> "${Fmt.qty(qty)} $symbol"; notional != null && notional > 0 -> "${Fmt.money(notional)} of $symbol"; else -> symbol }
            return "${side.replaceFirstChar { it.uppercase() }} $what" + (if (type == "limit" && limit != null) " at ${Fmt.price(limit)} or better" else " at the market price")
        }
    }
    data class Bot(val id: Long, val name: String, val kind: String, val account: String, val symbol: String, val active: Boolean, val everyMin: Int, val lastRun: Long?, val lastResult: String)
    data class Page(val pending: List<Pending>, val decided: List<Pending>, val paused: Boolean, val modes: Map<String, String>)

    private fun JSONObject.num(k: String): Double? = if (isNull(k) || !has(k)) null else optDouble(k).takeUnless { it.isNaN() }
    private fun objs(a: JSONArray?) = if (a == null) emptyList() else (0 until a.length()).mapNotNull { a.optJSONObject(it) }

    fun agent(o: JSONObject): Page {
        val all = objs(o.optJSONArray("orders")).map {
            Pending(it.optLong("id"), it.optString("agent").ifBlank { "AI agent" }, it.optString("account"), it.optString("symbol"), it.optString("side"),
                it.num("qty"), it.num("notional"), it.optString("type", "market"), it.num("limit_price"), it.num("est_usd"), it.optString("reason"), it.optString("status"), it.optLong("created_at"))
        }
        val b = o.optJSONObject("boundaries") ?: JSONObject()
        val eff = o.optJSONObject("effective") ?: JSONObject()
        return Page(all.filter { it.status == "pending" }, all.filter { it.status != "pending" }.take(20), b.optBoolean("paused"), eff.keys().asSequence().associateWith { eff.optString(it) })
    }

    fun bots(o: JSONObject): List<Bot> = objs(o.optJSONArray("bots")).map {
        Bot(it.optLong("id"), it.optString("name"), it.optString("kind"), it.optString("account"), it.optString("symbol"), it.optInt("active") == 1 || it.optBoolean("active"),
            it.optInt("every_min", 1440), it.optLong("last_run").takeIf { t -> t > 0 }, it.optString("last_result"))
    }

    val KINDS = mapOf("dca" to "Dollar-cost averaging", "grid" to "Grid", "scalp" to "Scalping", "rule" to "Plain-English rules")

    fun every(min: Int): String = when { min >= 1380 -> "daily"; min >= 60 -> "every ${min / 60} h"; else -> "every $min min" }
    fun mode(m: String?): String = when (m) { "auto" -> "Automatic"; "approve" -> "Ask me first"; "off" -> "Off"; else -> "Ask me first" }
}

@Composable
fun BotsScreen() {
    val app = LocalApp.current
    val open = web()
    val scope = rememberCoroutineScope()
    var tab by rememberSaveable { mutableStateOf(0) }
    val agent = rememberLoaded(app.version, everyMs = 30_000) { Bots.agent(Api.obj("/agent")) }
    val bots = rememberLoaded(app.version) { Bots.bots(Api.obj("/aibots")) }
    var note by remember { mutableStateOf<String?>(null) }
    var err by remember { mutableStateOf<String?>(null) }
    var confirm by remember { mutableStateOf<Bots.Pending?>(null) }
    var busy by remember { mutableStateOf<Long?>(null) }

    fun decide(o: Bots.Pending, approve: Boolean) {
        busy = o.id; err = null
        scope.launch {
            try {
                Api.post("/agent/orders/${o.id}/${if (approve) "approve" else "reject"}")
                note = if (approve) "Approved: ${o.describe()}." else "Rejected. Nothing was placed."
                agent.refresh(); app.version++
            } catch (e: ApiException) { err = e.message } finally { busy = null }
        }
    }

    Column(Modifier.fillMaxSize()) {
        BackHeader("Bots & AI agents") { app.back() }
        val waiting = agent.data?.pending?.size ?: 0
        Segmented(listOf(0, 1), tab, { if (it == 0) (if (waiting > 0) "Approvals ($waiting)" else "Approvals") else "My bots" }, Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) { tab = it }
        Banner(note, Pal.up, Modifier.padding(horizontal = 20.dp))
        Banner(err, Pal.down, Modifier.padding(horizontal = 20.dp))
        PullToRefreshBox(isRefreshing = (agent.busy && agent.data != null) || (bots.busy && bots.data != null), onRefresh = { agent.refresh(); bots.refresh() }, modifier = Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize()) {
                if (tab == 0) {
                    val p = agent.data
                    when {
                        p == null && agent.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(4) } }
                        p == null -> item { Box(Modifier.padding(20.dp)) { Problem(agent.error ?: "", agent::refresh) } }
                        else -> {
                            item {
                                Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Column(Modifier.weight(1f)) {
                                            Text(if (p.paused) "All agents are stopped" else "Agents may send orders", style = MaterialTheme.typography.titleSmall, color = if (p.paused) Pal.down else MaterialTheme.colorScheme.onSurface)
                                            Text("One switch stops every connected agent's orders at once. They can still read prices.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                        }
                                        Switch(!p.paused, onCheckedChange = { on ->
                                            scope.launch {
                                                try { Api.post("/agent/stop", JSONObject().put("paused", !on)); note = if (on) "Agents may send orders again, within your limits." else "Every agent's orders are stopped."; agent.refresh() }
                                                catch (e: ApiException) { err = e.message }
                                            }
                                        })
                                    }
                                    if (p.modes.isNotEmpty()) {
                                        Spacer(Modifier.height(8.dp))
                                        p.modes.forEach { (acct, m) ->
                                            Text("${if (acct == "paper") "Practice account" else app.accounts.firstOrNull { it.optString("id") == acct }?.optString("name") ?: acct}: ${Bots.mode(m)}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                        }
                                    }
                                }
                            }
                            if (p.pending.isEmpty()) item {
                                Empty(Icons.Outlined.SmartToy, "Nothing waiting", "Orders your AI agents draft wait here when an account is set to \"Ask me first\". Connect an agent and set its limits on the full page.", "Agents and limits") { open("/app#/agents?web=1") }
                            } else {
                                item { SectionTitle("Waiting for you", Modifier.padding(horizontal = 20.dp).padding(top = 8.dp)) }
                                items(p.pending, key = { "a" + it.id }) { o ->
                                    Glass(Modifier.padding(horizontal = 20.dp, vertical = 5.dp).fillMaxWidth().animateContentSize(), padding = 14.dp) {
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            TickerBadge(o.symbol, 40.dp)
                                            Spacer(Modifier.width(12.dp))
                                            Column(Modifier.weight(1f)) {
                                                Text(o.describe(), style = MaterialTheme.typography.titleSmall)
                                                Text("${o.agent} · ${if (o.live) "real money" else "practice"}${o.est?.let { " · about ${Fmt.money(it)}" } ?: ""}", style = MaterialTheme.typography.bodySmall, color = if (o.live) Pal.live else Pal.muted)
                                            }
                                        }
                                        if (o.reason.isNotBlank()) Text("Why: ${o.reason}", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 8.dp))
                                        Spacer(Modifier.height(10.dp))
                                        if (busy == o.id) Box(Modifier.fillMaxWidth().height(48.dp), contentAlignment = Alignment.Center) { MiniSpinner() }
                                        else Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            SoftButton("Reject", Modifier.weight(1f), tint = Pal.muted) { decide(o, false) }
                                            SoftButton("Approve", Modifier.weight(1f), tint = Pal.up) { if (o.live) confirm = o else decide(o, true) }
                                        }
                                    }
                                }
                            }
                            if (p.decided.isNotEmpty()) {
                                item { SectionTitle("Decided", Modifier.padding(horizontal = 20.dp).padding(top = 8.dp)) }
                                items(p.decided, key = { "d" + it.id }) { o ->
                                    Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Text(o.describe(), style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Tag(o.status, when (o.status) { "placed", "approved", "filled" -> Pal.up; "rejected", "failed", "blocked" -> Pal.down; else -> Pal.muted })
                                    }
                                }
                            }
                        }
                    }
                } else {
                    val list = bots.data
                    when {
                        list == null && bots.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(4) } }
                        list == null -> item { Box(Modifier.padding(20.dp)) { Problem(bots.error ?: "", bots::refresh) } }
                        list.isEmpty() -> item {
                            Empty(Icons.Outlined.SmartToy, "No bots yet", "Describe a strategy in plain English, backtest it and run it with practice money. Building a bot happens on the full page.", "Build a bot") { open("/app#/aibots?web=1") }
                        }
                        else -> {
                            items(list, key = { "b" + it.id }) { b ->
                                Glass(Modifier.padding(horizontal = 20.dp, vertical = 5.dp).fillMaxWidth(), padding = 14.dp) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        TickerBadge(b.symbol, 40.dp)
                                        Spacer(Modifier.width(12.dp))
                                        Column(Modifier.weight(1f)) {
                                            Text(b.name, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text("${Bots.KINDS[b.kind] ?: b.kind} · ${b.symbol} · ${Bots.every(b.everyMin)} · ${if (b.account == "paper") "practice" else "real money"}",
                                                style = MaterialTheme.typography.bodySmall, color = if (b.account == "paper") Pal.muted else Pal.live, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                        Switch(b.active, onCheckedChange = { on ->
                                            scope.launch {
                                                try { Api.call("PUT", "/aibots/${b.id}", JSONObject().put("active", on)); note = "${b.name} is ${if (on) "on" else "off"}."; bots.refresh() }
                                                catch (e: ApiException) { err = e.message }
                                            }
                                        })
                                    }
                                    val last = b.lastRun?.let { Crashes.ago(it) }
                                    Text(if (last == null) "Not run yet." else "Last run $last${if (b.lastResult.isNotBlank()) ": ${b.lastResult}" else ""}", style = MaterialTheme.typography.bodySmall, color = Pal.faint,
                                        maxLines = 2, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp))
                                }
                            }
                            item { SoftButton("Build or backtest a bot", Modifier.padding(20.dp).fillMaxWidth(), tint = Pal.muted) { open("/app#/aibots?web=1") } }
                        }
                    }
                }
                item { Spacer(Modifier.height(24.dp)) }
            }
        }
    }
    confirm?.let { o ->
        AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text("Approve a real-money order?") },
            text = { Text("${o.describe()} on ${app.accounts.firstOrNull { it.optString("id") == o.account }?.optString("name") ?: o.account}. This sends a real order with real money. Your limits and risk controls are checked again before it is placed.") },
            confirmButton = { TextButton(onClick = { confirm = null; decide(o, true) }) { Text("Approve", color = Pal.live) } },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text("Not now") } },
        )
    }
}
