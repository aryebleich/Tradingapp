package com.brightolio.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject

/**
 * WATCH-01 in the app: account alerts and the daily report (the website's Risk controls card, GET and PUT
 * /api/account-watch). Off until the member turns them on. Messages go to the inbox and to devices with
 * notifications on, never by email or text. Nothing is bought, sold or changed.
 */
object AccountWatch {
    data class Settings(val on: Boolean, val report: Boolean, val accounts: List<String>, val dropPct: Double, val posPct: Double, val lossPct: Double)
    data class View(val settings: Settings, val accounts: List<Pair<String, String>>, val paid: Boolean, val hasLossLimit: Boolean)

    fun parse(d: JSONObject): View {
        val s = d.optJSONObject("settings") ?: JSONObject()
        val ids = s.optJSONArray("accounts")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
        return View(Settings(s.optBoolean("on"), s.optBoolean("report"), ids, s.num("dropPct") ?: 10.0, s.num("posPct") ?: 25.0, s.num("lossPct") ?: 80.0),
            d.optJSONArray("accounts")?.objects().orEmpty().map { it.optString("id") to it.optString("name") }, d.optBoolean("paid"), d.optBoolean("hasLossLimit"))
    }
    /** A level as the form shows it: 10 not 10.0. */
    fun show(v: Double) = if (v == Math.floor(v)) v.toLong().toString() else v.toString()
    /** The accounts ticked when the form opens: the saved ones, or the only one there is. */
    fun picked(v: View) = if (v.accounts.size == 1) listOf(v.accounts[0].first) else v.settings.accounts.filter { id -> v.accounts.any { it.first == id } }
    fun body(on: Boolean, report: Boolean, drop: String, pos: String, loss: String, accounts: List<String>) = JSONObject().put("on", on).put("report", report)
        .put("dropPct", drop.trim()).put("posPct", pos.trim()).put("lossPct", loss.trim()).put("accounts", JSONArray(accounts))
}

@Composable
fun AccountWatchScreen() {
    val app = LocalApp.current
    val data = rememberLoaded("watch") { AccountWatch.parse(Api.obj("/account-watch")) }
    val act = rememberAction()
    var on by remember { mutableStateOf(false) }
    var report by remember { mutableStateOf(false) }
    var drop by remember { mutableStateOf("") }
    var pos by remember { mutableStateOf("") }
    var loss by remember { mutableStateOf("") }
    val picked = remember { mutableStateListOf<String>() }
    var filled by remember { mutableStateOf(false) }
    val v = data.data
    LaunchedEffect(v) {
        if (v != null && !filled) {
            on = v.settings.on; report = v.settings.report && v.paid
            drop = AccountWatch.show(v.settings.dropPct); pos = AccountWatch.show(v.settings.posPct); loss = AccountWatch.show(v.settings.lossPct)
            picked.clear(); picked.addAll(AccountWatch.picked(v)); filled = true
        }
    }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Account alerts") { app.back() }
        when {
            v == null && data.error == null -> Box(Modifier.padding(20.dp)) { SkeletonRows(4) }
            v == null -> Box(Modifier.padding(20.dp)) { Problem(data.error ?: "", data::refresh) }
            else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
                Text("Checked every 15 minutes while the market is open. Messages go to your inbox, and to your devices if notifications are on. Nothing is bought or sold.",
                    color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp))
                Section("Account alerts", modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
                    SwitchLine("Tell me when an account needs a look", null, on) { on = it }
                    Input(drop, { drop = it.filter { c -> c.isDigit() || c == '.' }.take(5) }, "It falls this % from its high", Modifier.padding(top = 6.dp), number = true)
                    Input(pos, { pos = it.filter { c -> c.isDigit() || c == '.' }.take(5) }, "One position grows past (% of account)", Modifier.padding(top = 6.dp), number = true)
                    Input(loss, { loss = it.filter { c -> c.isDigit() || c == '.' }.take(5) }, "A day's loss uses this % of my daily loss limit", Modifier.padding(top = 6.dp), number = true)
                    Text("Use 0 to skip one. " + (if (v.hasLossLimit) "" else "The last one needs a daily loss limit, which you set in Risk controls on the website. ") + "Taking money out also counts as a fall.",
                        style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
                }
                Section("Daily report", modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    SwitchLine("Send me a report after the market closes", if (v.paid) "Each account's day, the trades you closed, what helped and hurt most, and earnings coming up." else "Part of Pro.", report, enabled = v.paid) { report = it }
                }
                Section("Accounts", modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    if (v.accounts.isEmpty()) Text("No connected account yet.", color = Pal.muted)
                    for ((id, name) in v.accounts) Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().pressable(label = name) { if (id in picked) picked.remove(id) else picked.add(id) }) {
                        Checkbox(id in picked, { c -> if (c) picked.add(id) else picked.remove(id) }); Text(name)
                    }
                }
                GradientButton("Save alerts", Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth(), enabled = !act.busy) {
                    act.run {
                        val back = AccountWatch.parse(Api.call("PUT", "/account-watch", AccountWatch.body(on, report, drop, pos, loss, picked.toList())) as? JSONObject ?: JSONObject())
                        data.data = back; "Saved"
                    }
                }
                ActionResult(act, Modifier.padding(horizontal = 20.dp))
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

@Composable
private fun SwitchLine(title: String, body: String?, on: Boolean, enabled: Boolean = true, onChange: (Boolean) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge, color = if (enabled) MaterialTheme.colorScheme.onSurface else Pal.muted)
            body?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Pal.muted) }
        }
        Switch(on, onCheckedChange = onChange, enabled = enabled)
    }
}
