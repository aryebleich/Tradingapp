package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject

/**
 * All accounts (MOBILE-37 part 3; the website's #/accounts, public/pages/combined.js): every Alpaca account in one
 * portfolio, each counted once (a duplicate or a master account is never added twice), real money and test money
 * never added together, and the member's own groups as separate views, all from GET /api/combined. Groups are made,
 * changed and deleted here (POST, PUT, DELETE /api/combined/groups). Adding API keys, an account's type and
 * Equalize accounts (which moves money) stay on the website page, one tap away.
 */
object Accounts {
    data class Totals(val count: Int, val equity: Double?, val dayPl: Double?, val dayPlPct: Double?, val unrealized: Double?, val cash: Double?, val buyingPower: Double?)
    data class Acct(val id: String, val label: String, val number: String?, val live: Boolean, val counted: Boolean, val why: String?, val equity: Double?, val dayPl: Double?, val dayPlPct: Double?, val unrealized: Double?, val positions: Int?, val share: Double?)
    data class Holding(val symbol: String, val qty: Double?, val value: Double?, val weight: Double?, val pnl: Double?, val pnlPct: Double?, val accounts: Int)
    data class Group(val id: String, val name: String, val accounts: List<String>)
    data class View(val live: Boolean, val totals: Totals, val accounts: List<Acct>, val holdings: List<Holding>, val groups: List<Group>, val points: List<Double>, val base: Double?)

    /** The chart periods, as the website names them (key sent to the server, label shown). */
    val PERIODS = listOf("1D" to "1D", "1W" to "1W", "1M" to "1M", "3M" to "3M", "6M" to "6M", "1A" to "1Y", "all" to "All")

    private fun str(o: JSONObject, k: String) = o.optString(k).takeIf { it.isNotBlank() && it != "null" }

    fun parse(d: JSONObject): View {
        val t = d.optJSONObject("totals") ?: JSONObject()
        val totals = Totals(t.optInt("count"), t.num("equity"), t.num("dayPl"), t.num("dayPlPct"), t.num("unrealized"), t.num("cash"), t.num("buyingPower"))
        val accts = d.optJSONArray("accounts")?.objects().orEmpty().map {
            Acct(it.optString("id"), str(it, "label") ?: it.optString("id"), str(it, "number"), it.optBoolean("live"), it.optBoolean("counted"), str(it, "why"),
                it.num("equity"), it.num("dayPl"), it.num("dayPlPct"), it.num("unrealized"), if (it.has("positions") && !it.isNull("positions")) it.optInt("positions") else null, it.num("share"))
        }
        val holdings = t.optJSONArray("positions")?.objects().orEmpty().map {
            Holding(it.optString("symbol"), it.num("qty"), it.num("value"), it.num("weight"), it.num("pnl"), it.num("pnlPct"), it.optJSONArray("accounts")?.length() ?: 0)
        }
        val groups = d.optJSONArray("groups")?.objects().orEmpty().map { g ->
            Group(g.optString("id"), g.optString("name"), g.optJSONArray("accounts")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty())
        }
        val h = d.optJSONObject("history")
        val pts = h?.optJSONArray("points")?.objects().orEmpty().mapNotNull { it.num("equity") }
        return View(d.optBoolean("live"), totals, accts, holdings, groups, pts, h?.num("baseValue"))
    }

    /** The status words beside an account, as the website shows them. */
    fun status(a: Acct): String? = when {
        a.counted -> "Counted"
        a.why == null -> null
        a.why.contains("Master") -> "Master · not added"
        a.why.contains("same Alpaca") -> "Duplicate · not added"
        else -> "Not added"
    }

    /** Only accounts added with their own keys can be removed here (the main connection is managed under Brokerages). */
    fun removable(id: String) = id.startsWith("alpaca:")

    fun groupBody(name: String, accounts: List<String>): JSONObject = JSONObject().put("name", name.trim()).put("accounts", JSONArray(accounts))
}

@Composable
fun AccountsScreen() {
    val app = LocalApp.current
    val open = web()
    var view by rememberSaveable { mutableStateOf("all") }
    var period by rememberSaveable { mutableStateOf("1M") }
    val data = rememberLoaded(view, period, app.version) { Accounts.parse(Api.obj("/combined?view=" + java.net.URLEncoder.encode(view, "UTF-8") + "&period=$period")) }
    val act = rememberAction()
    var editing by remember { mutableStateOf<Accounts.Group?>(null) }
    var removing by remember { mutableStateOf<Accounts.Acct?>(null) }
    var deleting by remember { mutableStateOf<Accounts.Group?>(null) }
    val website = { app.open(Screen.Web("/app#/accounts")) }
    Column(Modifier.fillMaxSize()) {
        BackHeader("All accounts") { app.back() }
        val d = data.data
        when {
            d == null && data.error == null -> Box(Modifier.padding(20.dp)) { SkeletonRows(5) }
            d == null -> Box(Modifier.padding(20.dp)) { Problem(data.error ?: "", data::refresh) }
            d.accounts.isEmpty() && view == "all" -> Empty(Icons.Outlined.AccountBalance, "No account linked yet",
                "Link an Alpaca account and it shows here with its value, holdings and history. Your practice account is on Home.", "Connect a brokerage") { open("/app#/brokers") }
            else -> LazyColumn(Modifier.fillMaxSize().navigationBarsPadding()) {
                item {
                    Column(Modifier.padding(horizontal = 20.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Tag(if (d.live) "Live" else "Paper", if (d.live) Pal.live else Pal.paper)
                            Spacer(Modifier.width(8.dp))
                            Text(if (d.live) "Real money" else "Paper (test) money", style = MaterialTheme.typography.labelLarge, color = Pal.muted)
                        }
                        Spacer(Modifier.height(6.dp))
                        Text("Every Alpaca account together, each counted once. The same account connected twice, or a master account that holds its sub accounts, is never added twice.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                        Spacer(Modifier.height(12.dp))
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Pill("All accounts", view == "all") { view = "all" }
                            for (g in d.groups) Pill(g.name, view == "g:" + g.id) { view = "g:" + g.id }
                            Pill("+ Group", false) { editing = Accounts.Group("", "", emptyList()) }
                        }
                    }
                }
                item {
                    val t = d.totals
                    Glass(Modifier.padding(horizontal = 20.dp, vertical = 10.dp).fillMaxWidth()) {
                        Text("Total value · ${t.count} account${if (t.count == 1) "" else "s"}", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
                        RollingMoney(t.equity, MaterialTheme.typography.displaySmall, hidden = app.hide)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            ChangePill(t.dayPlPct)
                            Spacer(Modifier.width(8.dp))
                            Text(if (app.hide) "Today" else "${Fmt.signed(t.dayPl)} today", style = MaterialTheme.typography.bodyMedium.merge(Num), color = Pal.muted)
                        }
                        Spacer(Modifier.height(12.dp))
                        val m: (Double?) -> String = { if (app.hide) "••••" else Fmt.money(it) }
                        Stats(listOf(
                            "Open profit / loss" to (if (app.hide) "••••" else Fmt.signed(t.unrealized)),
                            (if (t.cash != null && (t.equity ?: 0.0) > 0) String.format(java.util.Locale.US, "Cash · %.1f%%", t.cash / t.equity!! * 100) else "Cash") to m(t.cash),
                            "Buying power" to m(t.buyingPower),
                            "Holdings" to d.holdings.size.toString(),
                        ))
                        Spacer(Modifier.height(12.dp))
                        if (d.points.size > 1) TouchChart(d.points, height = 170.dp, baseline = d.base ?: d.points.first(), description = "Value of the accounts in this view over time")
                        Row(Modifier.fillMaxWidth().padding(top = 8.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            for ((k, label) in Accounts.PERIODS) Pill(label, k == period) { period = k }
                        }
                        Text("One line for the accounts in this view, added together at each moment.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 6.dp))
                    }
                }
                item { SectionTitle("Accounts", Modifier.padding(horizontal = 20.dp)) }
                items(d.accounts, key = { "a:" + it.id }) { a ->
                    Glass(Modifier.padding(horizontal = 20.dp, vertical = 5.dp).fillMaxWidth()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(a.label, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(a.number ?: a.id, style = MaterialTheme.typography.bodySmall, color = Pal.faint)
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(if (app.hide) "••••" else Fmt.money(a.equity), style = MaterialTheme.typography.titleMedium.merge(Num))
                                if (a.dayPl != null) Text("${if (app.hide) "" else Fmt.signed(a.dayPl) + " "}${Fmt.pct(a.dayPlPct)}", style = MaterialTheme.typography.bodySmall.merge(Num), color = if (a.dayPl >= 0) Pal.up else Pal.down)
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                            Accounts.status(a)?.let { Tag(it, if (a.counted) Pal.up else Pal.muted) }
                            Tag(if (a.live) "Live" else "Paper", if (a.live) Pal.live else Pal.paper)
                            if (a.share != null) Text("${a.share}% of the total", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                        }
                        if (!a.counted && a.why != null) Text(a.why, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
                        if (a.share != null) Box(Modifier.padding(top = 8.dp).fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(Pal.stroke)) {
                            Box(Modifier.fillMaxHeight().fillMaxWidth((a.share / 100).toFloat().coerceIn(0f, 1f)).clip(RoundedCornerShape(3.dp)).background(MaterialTheme.colorScheme.primary))
                        }
                        Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SoftButton("Open", Modifier.weight(1f)) { app.pick(a.id); app.stack.clear(); app.tab = Tab.Home }
                            if (Accounts.removable(a.id)) SoftButton("Remove", Modifier.weight(1f), tint = Pal.down) { removing = a }
                        }
                    }
                }
                if (d.holdings.isNotEmpty()) {
                    item { SectionTitle("Holdings across these accounts", Modifier.padding(horizontal = 20.dp).padding(top = 12.dp)) }
                    items(d.holdings, key = { "h:" + it.symbol }) { h ->
                        Row(Modifier.fillMaxWidth().pressable(label = h.symbol) { app.asset(h.symbol) }.padding(horizontal = 20.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                            TickerBadge(h.symbol, 40.dp)
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Text(h.symbol, style = MaterialTheme.typography.titleMedium)
                                Text("${Fmt.qty(h.qty)} shares · ${h.weight ?: 0.0}% · in ${h.accounts} account${if (h.accounts == 1) "" else "s"}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(if (app.hide) "••••" else Fmt.money(h.value), style = MaterialTheme.typography.titleMedium.merge(Num))
                                Text("${if (app.hide) "" else Fmt.signed(h.pnl) + " "}${Fmt.pct(h.pnlPct)}", style = MaterialTheme.typography.bodySmall.merge(Num), color = if ((h.pnl ?: 0.0) >= 0) Pal.up else Pal.down)
                            }
                        }
                    }
                }
                item {
                    Section("Groups", "Your own sub accounts: put accounts together (for example Retirement, Kids, Trading) and each group gets its own view above, with its own totals and chart.", Modifier.padding(horizontal = 20.dp, vertical = 12.dp)) {
                        for (g in d.groups) Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(g.name, style = MaterialTheme.typography.titleSmall)
                                Text("${g.accounts.size} account${if (g.accounts.size == 1) "" else "s"}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                            }
                            TextButton(onClick = { editing = g }) { Text("Edit") }
                            TextButton(onClick = { deleting = g }) { Text("Delete", color = Pal.down) }
                        }
                        SoftButton("New group", Modifier.fillMaxWidth().padding(top = 6.dp)) { editing = Accounts.Group("", "", emptyList()) }
                        ActionResult(act, Modifier.padding(top = 8.dp))
                    }
                }
                item {
                    Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 24.dp)) {
                        Text("Adding an Alpaca account with its API keys, an account's type (separate, sub account or master) and Equalize accounts are on the website page.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                        SoftButton("Open the website page", Modifier.fillMaxWidth().padding(top = 8.dp), tint = Pal.muted) { website() }
                    }
                }
            }
        }
    }
    editing?.let { g ->
        GroupEditor(g, data.data?.accounts.orEmpty(), onDismiss = { editing = null }) { name, picked ->
            editing = null
            act.run {
                val body = Accounts.groupBody(name, picked)
                if (g.id.isEmpty()) Api.post("/combined/groups", body) else Api.call("PUT", "/combined/groups/${g.id}", body)
                LoadedCache.clear(); app.version++
                "Saved"
            }
        }
    }
    removing?.let { a ->
        AlertDialog(
            onDismissRequest = { removing = null },
            title = { Text("Remove ${a.label}?") },
            text = { Text("Remove this account from Brightolio? Nothing changes at Alpaca.") },
            confirmButton = { TextButton(onClick = { removing = null; act.run { Api.call("DELETE", "/alpaca/accounts/" + java.net.URLEncoder.encode(a.id, "UTF-8")); app.loadAccounts(); app.version++; "Removed" } }) { Text("Remove", color = Pal.down) } },
            dismissButton = { TextButton(onClick = { removing = null }) { Text("Cancel") } },
        )
    }
    deleting?.let { g ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text("Delete ${g.name}?") },
            text = { Text("Delete this group? The accounts stay as they are.") },
            confirmButton = { TextButton(onClick = { deleting = null; act.run { Api.call("DELETE", "/combined/groups/${g.id}"); if (view == "g:" + g.id) view = "all"; LoadedCache.clear(); app.version++; "Deleted" } }) { Text("Delete", color = Pal.down) } },
            dismissButton = { TextButton(onClick = { deleting = null }) { Text("Cancel") } },
        )
    }
}

/** Make or change a group: a name and the accounts in it. */
@Composable
private fun GroupEditor(g: Accounts.Group, accounts: List<Accounts.Acct>, onDismiss: () -> Unit, onSave: (String, List<String>) -> Unit) {
    var name by remember { mutableStateOf(g.name) }
    val picked = remember { mutableStateListOf<String>().apply { addAll(g.accounts) } }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (g.id.isEmpty()) "New group" else "Edit ${g.name}") },
        text = {
            Column {
                Input(name, { name = it.take(40) }, "Group name", hint = "e.g. Retirement")
                Spacer(Modifier.height(8.dp))
                for (a in accounts.filter { it.id == "alpaca" || it.id.startsWith("alpaca:") }) Row(Modifier.fillMaxWidth().pressable(label = a.label) { if (a.id in picked) picked.remove(a.id) else picked.add(a.id) }, verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(a.id in picked, { on -> if (on) picked.add(a.id) else picked.remove(a.id) })
                    Text(a.label, style = MaterialTheme.typography.bodyMedium)
                }
            }
        },
        confirmButton = { TextButton(enabled = name.isNotBlank() && picked.isNotEmpty(), onClick = { onSave(name, picked.toList()) }) { Text("Save group") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}
