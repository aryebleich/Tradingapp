@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject

// ---------------- AI signals (GET /api/aisignals, PUT /api/aisignals/auto) ----------------

object Signals {
    data class Signal(val symbol: String, val setup: String, val winRate: Double?, val avgReturn: Double?, val samples: Int, val entry: Double?, val stop: Double?, val target: Double?, val horizon: Int)
    data class Trade(val symbol: String, val status: String, val qty: Double?, val entry: Double?, val exit: Double?, val account: String)
    data class Auto(val enabled: Boolean, val account: String, val perTradeUsd: Double, val maxOpen: Int, val minWinRate: Double)
    data class View(val day: String, val total: Int, val shown: Int, val signals: List<Signal>, val auto: Auto, val autoAllowed: String, val trades: List<Trade>)

    fun parse(o: JSONObject): View {
        val a = o.optJSONObject("auto") ?: JSONObject()
        return View(
            o.optString("day").takeIf { it != "null" }.orEmpty(), o.optInt("total"), o.optInt("shown"),
            o.optJSONArray("signals")?.objects().orEmpty().map {
                Signal(it.optString("symbol"), it.optString("setupName", it.optString("setup")), it.num("win_rate"), it.num("avg_return"), it.optInt("samples"), it.num("entry"), it.num("stop"), it.num("target"), it.optInt("horizon"))
            },
            Auto(a.optBoolean("enabled"), a.optString("account", "paper"), a.optDouble("perTradeUsd", 1000.0), a.optInt("maxOpen", 5), a.optDouble("minWinRate", 55.0)),
            o.optJSONObject("limits")?.optString("signalAuto", "off") ?: "off",
            o.optJSONArray("trades")?.objects().orEmpty().map { Trade(it.optString("symbol"), it.optString("status"), it.num("qty"), it.num("entry"), it.num("exit_price"), it.optString("account", "paper")) },
        )
    }

    /** The plain record line: never a promise. */
    fun record(s: Signal) = "Rose ${s.winRate?.toInt() ?: "–"}% of ${s.samples} past times within ${s.horizon} trading days, by ${Fmt.pct(s.avgReturn)} on average."

    /** Risk and reward of the stop and target, per share. */
    fun ratio(s: Signal): String? {
        val e = s.entry ?: return null; val st = s.stop ?: return null; val t = s.target ?: return null
        val risk = e - st; if (risk <= 0) return null
        return "Risk ${Fmt.price(risk)} to make ${Fmt.price(t - e)} a share (1 : ${"%.1f".format((t - e) / risk)})"
    }

    fun statusWord(s: String) = when (s) { "open" -> "Open"; "opening" -> "Placing"; "closing" -> "Closing"; "failed" -> "Not placed"; "target" -> "Hit target"; "stop" -> "Stopped out"; "time" -> "Time exit"; else -> s.replaceFirstChar { it.uppercase() } }

    /** PUT /aisignals/auto replaces the settings: everything goes with it. The app only switches the practice account. */
    fun autoBody(a: Auto, on: Boolean): JSONObject = JSONObject().put("enabled", on).put("account", "paper").put("perTradeUsd", a.perTradeUsd).put("maxOpen", a.maxOpen).put("minWinRate", a.minWinRate)
}

@Composable
fun SignalsScreen() {
    val app = LocalApp.current
    val d = rememberLoaded("signals", app.version) { Signals.parse(Api.obj("/aisignals")) }
    val act = rememberAction()
    var ask by remember { mutableStateOf<Boolean?>(null) }
    val pad = Modifier.padding(horizontal = 20.dp)
    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { BackHeader("AI signals") { app.back() } }
            val v = d.data
            when {
                v == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(6) } }
                v == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                else -> {
                    item {
                        Text("Every night a dozen setups are tested on about 70 stocks' whole history. These are the ones showing on the latest close, with how they did before. Past results don't predict future ones; signals are information, not advice.",
                            style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = pad)
                    }
                    if (v.signals.isEmpty()) item {
                        Column(pad) { Empty(Icons.Outlined.Bolt, "No signals today", "None of the setups showed on the latest close. That's normal on quiet days.") }
                    } else {
                        item { SectionTitle("For ${v.day}${if (v.total > v.shown) " · ${v.shown} of ${v.total}" else ""}", pad) }
                        items(v.signals, key = { it.symbol + it.setup }) { s ->
                            Glass(pad.fillMaxWidth(), onClick = { app.asset(s.symbol) }) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    TickerBadge(s.symbol, 38.dp)
                                    Spacer(Modifier.width(12.dp))
                                    Column(Modifier.weight(1f)) {
                                        Text(s.symbol, style = MaterialTheme.typography.titleMedium)
                                        Text(s.setup, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                    }
                                    Tag("${s.winRate?.toInt() ?: "–"}% rose", if ((s.winRate ?: 0.0) >= 60) Pal.up else Pal.muted)
                                }
                                Text(Signals.record(s), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 10.dp))
                                androidx.compose.foundation.layout.FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                    Text("Entry ${Fmt.price(s.entry)}", maxLines = 1, style = MaterialTheme.typography.labelMedium.merge(Num))
                                    Text("Stop ${Fmt.price(s.stop)}", maxLines = 1, style = MaterialTheme.typography.labelMedium.merge(Num), color = Pal.down)
                                    Text("Target ${Fmt.price(s.target)}", maxLines = 1, style = MaterialTheme.typography.labelMedium.merge(Num), color = Pal.up)
                                }
                                Signals.ratio(s)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 4.dp)) }
                                Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    SoftButton("Chart", Modifier.weight(1f)) { app.asset(s.symbol) }
                                    SoftButton("Buy", Modifier.weight(1f), tint = Pal.up) { app.trade(s.symbol, "buy") }
                                }
                            }
                        }
                    }
                    item {
                        Section("Automatic trades", when {
                            v.autoAllowed == "off" -> "Not included in your plan."
                            v.auto.enabled && v.auto.account != "paper" -> "On for ${v.auto.account}. Real-account settings are changed on the website."
                            else -> "On the practice account: up to ${v.auto.maxOpen} at a time, ${Fmt.money(v.auto.perTradeUsd)} each, signals that rose at least ${v.auto.minWinRate.toInt()}% of the time. Stops and targets are managed for you."
                        }, pad) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text("Trade signals on Paper", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
                                Switch(v.auto.enabled && v.auto.account == "paper", { ask = it }, enabled = !act.busy && v.autoAllowed != "off" && !(v.auto.enabled && v.auto.account != "paper"))
                            }
                            SoftButton("Change amounts on the website", Modifier.fillMaxWidth().padding(top = 6.dp)) { app.open(Screen.Web("/app#/aisignals?web=1")) }
                            ActionResult(act, Modifier.padding(top = 6.dp))
                        }
                    }
                    if (v.trades.isNotEmpty()) item {
                        Section("Signal trades", modifier = pad) {
                            for (t in v.trades.take(12)) Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(t.symbol, style = MaterialTheme.typography.titleSmall)
                                    Text("${Fmt.qty(t.qty)} at ${Fmt.price(t.entry)}${t.exit?.let { " → ${Fmt.price(it)}" } ?: ""} · ${if (t.account == "paper") "Paper" else t.account}", style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted)
                                }
                                val pnl = t.exit?.let { x -> t.entry?.let { (x / it - 1) * 100 } }
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(Signals.statusWord(t.status), style = MaterialTheme.typography.labelMedium)
                                    pnl?.let { Text(Fmt.pct(it), style = MaterialTheme.typography.bodySmall.merge(Num), color = if (it >= 0) Pal.up else Pal.down) }
                                }
                            }
                        }
                    }
                }
            }
            item { Spacer(Modifier.height(24.dp)) }
        }
    }
    ask?.let { on ->
        val a = d.data?.auto
        AlertDialog(
            onDismissRequest = { ask = null },
            title = { Text(if (on) "Trade signals automatically on Paper?" else "Stop automatic signal trades?") },
            text = { Text(if (on) "After each open, the best signals are bought on your practice account with pretend money, and closed at their target, stop or time limit. Days you paused are skipped." else "No new signal trades will be placed. Open ones keep their stops and targets.") },
            confirmButton = {
                TextButton(onClick = {
                    ask = null
                    if (a != null) act.run { Api.call("PUT", "/aisignals/auto", Signals.autoBody(a, on)); d.refresh(); if (on) "On for Paper." else "Off." }
                }) { Text(if (on) "Turn on" else "Turn off") }
            },
            dismissButton = { TextButton(onClick = { ask = null }) { Text("Cancel") } },
        )
    }
}
