@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material.icons.automirrored.outlined.Login
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import org.json.JSONObject

/** One brokerage the member can connect (GET /api/brokerages, src/ext/brokers.js). */
data class Brokerage(
    val id: String, val name: String, val about: String, val kind: String, val available: Boolean,
    val connected: Boolean, val live: Boolean, val last4: String?, val fields: List<BrokerField>,
)

data class BrokerField(val key: String, val label: String, val secret: Boolean, val checkbox: Boolean)

object Brokers {
    fun parse(o: JSONObject) = Brokerage(
        o.optString("id"), o.optString("name"), o.optString("about"), o.optString("kind"), o.optBoolean("available", o.optString("kind") == "token"),
        o.optBoolean("connected"), o.optBoolean("live"), o.optString("account").takeIf { it.isNotBlank() && it != "null" },
        o.optJSONArray("fields")?.objects()?.map { BrokerField(it.optString("k"), it.optString("label"), it.optBoolean("secret"), it.optString("type") == "checkbox") }.orEmpty(),
    )

    /** "Live money", "Test money" or "Paper": the same words as everywhere else in the app. */
    fun moneyLabel(id: String, live: Boolean) = when { id == "paper" -> "Paper"; live -> "Live money"; else -> "Test money" }
}

/**
 * Brokerages & accounts: every account the member connected, on the website or here, with its balance and
 * whether it trades real money; pick the one the app uses; connect Alpaca (sign-in or API keys) and the
 * other brokerages; disconnect. Live accounts are the member's real money at their broker.
 */
@Composable
fun BrokersScreen() {
    val app = LocalApp.current
    val accounts = rememberLoaded("accts", app.version) { app.loadAccounts(); app.accounts }
    val status = rememberLoaded("alpst", app.version) { runCatching { Api.obj("/alpaca/status") }.getOrNull() }
    val list = rememberLoaded("brk", app.version) { Api.arr("/brokerages").objects().map(Brokers::parse) }
    val more = rememberLoaded("snap", app.version) { runCatching { Api.obj("/snaptrade").optBoolean("on") }.getOrDefault(false) }
    val balances = remember { mutableStateMapOf<String, Account?>() }
    var confirm by remember { mutableStateOf<Brokerage?>(null) }

    fun reload() { accounts.refresh(); status.refresh(); list.refresh(); balances.clear() }

    PullToRefreshBox(isRefreshing = list.busy && list.data != null, onRefresh = ::reload, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding()) {
            item { BackHeader("Brokerages & accounts") { app.back() } }
            item {
                Text(
                    "Connect the brokerage account you already have. Accounts you connected on the website show up here too, and you can trade them from the app.",
                    style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp),
                )
            }
            item { SectionTitle("Your accounts", Modifier.padding(horizontal = 20.dp).padding(top = 14.dp)) }
            item {
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth(), padding = 8.dp) {
                    val a = accounts.data
                    if (a == null) SkeletonRows(2)
                    else for (x in a) {
                        val id = x.optString("id")
                        val live = x.optBoolean("live")
                        val bal = balances[id]
                        androidx.compose.runtime.LaunchedEffect(id) { if (!balances.containsKey(id)) balances[id] = runCatching { Repo.account(id) }.getOrNull() }
                        ListRow(
                            x.optString("name").ifBlank { id }, bal?.equity?.let { "Value " + if (app.hide) "••••" else Fmt.money(it) } ?: "",
                            Modifier.padding(horizontal = 8.dp),
                            leading = { Icon(Icons.Outlined.AccountBalance, null, tint = if (live) Pal.live else MaterialTheme.colorScheme.primary) },
                            onClick = { app.pick(id) },
                        ) {
                            Column(horizontalAlignment = Alignment.End) {
                                Tag(Brokers.moneyLabel(id, live), if (id == "paper") Pal.paper else if (live) Pal.live else Pal.muted)
                                Spacer(Modifier.height(4.dp))
                                if (app.account == id) Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Outlined.CheckCircle, null, tint = Pal.up, modifier = Modifier.padding(end = 4.dp))
                                    Text("In use", style = MaterialTheme.typography.labelMedium, color = Pal.up)
                                } else Text("Use", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                            }
                        }
                    }
                }
            }
            if (app.live) item {
                Banner("You are using a live account: orders from the app trade real money at your broker.", Pal.live, Modifier.padding(horizontal = 20.dp, vertical = 4.dp))
            }
            item { SectionTitle("Alpaca", Modifier.padding(horizontal = 20.dp).padding(top = 14.dp)) }
            item { AlpacaCard(status.data, accounts.data) { app.version++ } }
            item { SectionTitle("Other brokerages", Modifier.padding(horizontal = 20.dp).padding(top = 14.dp)) }
            when {
                list.data == null && list.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(3) } }
                list.data == null -> item { Column(Modifier.padding(20.dp)) { Problem(list.error ?: "", list::refresh) } }
                else -> for (b in list.data!!) item(key = b.id) { BrokerCard(b, onDisconnect = { confirm = b }) { app.version++ } }
            }
            // SNAP-02: brokers linked through SnapTrade, on the website's page; the broker's sign-in opens in a browser tab.
            if (more.data == true) item {
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth(), padding = 8.dp) {
                    ListRow(
                        "More brokers", "Link accounts at other brokers, to view or to trade", Modifier.padding(horizontal = 8.dp),
                        leading = { Icon(Icons.Outlined.AccountBalance, null, tint = MaterialTheme.colorScheme.primary) },
                        onClick = { app.open(Screen.Web("/app#/brokers?web=1")) },
                    )
                }
            }
            item {
                Text(
                    "Keys and tokens are encrypted before they are stored, and you can disconnect at any time (also revoke access at your broker). Live accounts trade real money. Your money and positions stay with your broker.",
                    style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(20.dp),
                )
            }
        }
    }
    confirm?.let { b ->
        val act = rememberAction()
        AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text("Disconnect ${b.name}?") },
            text = { Text("Strategies and alerts using it stop sending orders there. Your money stays at ${b.name}.") },
            confirmButton = {
                TextButton(onClick = {
                    act.run { Api.call("DELETE", "/brokerages/${b.id}"); if (app.account == b.id) app.pick("paper"); confirm = null; app.version++; null }
                }) { Text("Disconnect", color = Pal.down) }
            },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun AlpacaCard(status: JSONObject?, accounts: List<JSONObject>?, onChange: () -> Unit) {
    val open = web()
    val app = LocalApp.current
    val alpaca = accounts?.firstOrNull { it.optString("id") == "alpaca" }
    val connected = status?.optJSONObject("active") != null || alpaca != null
    val live = status?.optJSONObject("active")?.optBoolean("live") ?: alpaca?.optBoolean("live") ?: false
    val oauth = status?.optJSONObject("oauth")?.optBoolean("enabled") == true
    var keys by remember { mutableStateOf(false) }
    val act = rememberAction()
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Alpaca", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            if (connected) Tag("Connected · " + if (live) "live" else "paper", if (live) Pal.live else Pal.up) else Tag("Not connected", Pal.muted)
        }
        Spacer(Modifier.height(6.dp))
        Text("Commission-free stocks, ETFs, options and crypto, with fractional shares. Sign in to the Alpaca account you have, or connect it with API keys.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        Spacer(Modifier.height(12.dp))
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (oauth) SoftButton(if (connected) "Sign in again" else "Sign in with Alpaca", Modifier.fillMaxWidth(), icon = Icons.AutoMirrored.Outlined.Login) {
                act.run { open(Api.obj("/alpaca/oauth/start").optString("url")); null }
            }
            SoftButton(if (keys) "Hide API keys" else "Connect with API keys", Modifier.fillMaxWidth(), icon = Icons.Outlined.Key) { keys = !keys }
            AnimatedVisibility(keys) { KeysForm { onChange(); keys = false } }
            SoftButton("Open a new Alpaca account", Modifier.fillMaxWidth(), icon = Icons.Outlined.PersonAdd) { open("/app#/account") }
            if (connected && app.account != "alpaca") SoftButton("Use Alpaca in the app", Modifier.fillMaxWidth()) { app.pick("alpaca") }
        }
        ActionResult(act, Modifier.padding(top = 8.dp))
    }
}

@Composable
private fun KeysForm(onDone: () -> Unit) {
    var id by remember { mutableStateOf("") }
    var secret by remember { mutableStateOf("") }
    var live by remember { mutableStateOf(false) }
    val act = rememberAction()
    Column(Modifier.padding(top = 4.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Input(id, { id = it.trim() }, "API key ID")
        Input(secret, { secret = it.trim() }, "Secret key", secret = true)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Live account (real money)", style = MaterialTheme.typography.bodyLarge)
                Text(if (live) "Orders will use real money in your Alpaca account." else "Off: paper keys from Alpaca's paper dashboard.", style = MaterialTheme.typography.bodySmall, color = if (live) Pal.live else Pal.muted)
            }
            Switch(live, { live = it })
        }
        GradientButton(if (live) "Connect live account" else "Connect paper account", Modifier.fillMaxWidth(), enabled = id.isNotBlank() && secret.isNotBlank(), busy = act.busy) {
            act.run {
                Api.post("/alpaca/keys", JSONObject().put("keyId", id).put("secret", secret).put("live", live))
                onDone(); "Connected"
            }
        }
        ActionResult(act)
    }
}

@Composable
private fun BrokerCard(b: Brokerage, onDisconnect: () -> Unit, onChange: () -> Unit) {
    val open = web()
    val app = LocalApp.current
    var form by remember { mutableStateOf(false) }
    val values = remember { mutableStateMapOf<String, String>() }
    val checks = remember { mutableStateMapOf<String, Boolean>() }
    var sim by remember { mutableStateOf(false) }
    val act = rememberAction()
    val summary = rememberLoaded("sum", b.id, b.connected) { if (b.connected) runCatching { Api.obj("/brokerages/${b.id}/summary") }.getOrNull() else null }
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(b.name, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            if (b.connected) Tag("Connected · " + (if (b.live) "live" else "test") + (b.last4?.let { " · …$it" } ?: ""), if (b.live) Pal.live else Pal.up)
            else Tag("Not connected", Pal.muted)
        }
        Spacer(Modifier.height(6.dp))
        Text(b.about, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        Spacer(Modifier.height(10.dp))
        when {
            b.connected -> {
                summary.data?.let { s ->
                    Text(
                        "Value ${if (app.hide) "••••" else Fmt.money(s.num("equity"))} · cash ${if (app.hide) "••••" else Fmt.money(s.num("cash"))} · ${s.optJSONArray("positions")?.length() ?: 0} positions",
                        style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium,
                    )
                    Spacer(Modifier.height(10.dp))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (app.account != b.id) SoftButton("Use in the app", Modifier.weight(1f)) { app.pick(b.id) }
                    SoftButton("Disconnect", Modifier.weight(1f), tint = Pal.down, onClick = onDisconnect)
                }
            }
            b.kind == "token" -> {
                SoftButton(if (form) "Hide" else "Connect ${b.name}", Modifier.fillMaxWidth()) { form = !form }
                AnimatedVisibility(form) {
                    Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        for (f in b.fields) {
                            if (f.checkbox) Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(checks[f.key] == true, { checks[f.key] = it })
                                Text(f.label, style = MaterialTheme.typography.bodyMedium)
                            } else Input(values[f.key].orEmpty(), { values[f.key] = it.trim() }, f.label, secret = f.secret)
                        }
                        GradientButton("Connect ${b.name}", Modifier.fillMaxWidth(), busy = act.busy) {
                            act.run {
                                val body = JSONObject()
                                for (f in b.fields) if (f.checkbox) { if (checks[f.key] == true) body.put(f.key, "on") } else body.put(f.key, values[f.key].orEmpty())
                                val r = Api.post("/brokerages/${b.id}/connect", body)
                                onChange(); "Connected (" + (if (r.optBoolean("live")) "live" else "test") + " account)"
                            }
                        }
                    }
                }
            }
            b.available -> {
                if (b.id == "tradestation") Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(sim, { sim = it }); Spacer(Modifier.width(4.dp))
                    Text("Use the TradeStation simulator", style = MaterialTheme.typography.bodyMedium)
                }
                SoftButton("Sign in with ${b.name}", Modifier.fillMaxWidth(), icon = Icons.AutoMirrored.Outlined.Login) {
                    act.run { open(Api.post("/brokerages/${b.id}/start", JSONObject().put("sim", sim)).optString("url")); null }
                }
            }
            else -> Text("Not available yet: ${b.name} sign-in is still being set up.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        }
        ActionResult(act, Modifier.padding(top = 8.dp))
    }
}
