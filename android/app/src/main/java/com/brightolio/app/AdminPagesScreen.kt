package com.brightolio.app

import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.MarkEmailRead
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject

/**
 * Admin → Support inbox and Admin → Admins in the app (MOBILE-37 part 4; the website's admin-support in
 * public/pages/admin-main.js and admin-admins in public/pages/owner.js). Admins only; every call goes through the
 * SEC-27 security question (AdminAsk.guarded). Nothing here is saved on the phone.
 */
object AdminPages {
    data class Message(val id: Long, val at: Long, val name: String, val email: String, val subject: String, val body: String)
    data class Entry(val value: String, val builtIn: String?, val kind: String)
    data class Admins(val emails: List<Entry>, val phones: List<Entry>)

    private fun strs(a: JSONArray?) = (0 until (a?.length() ?: 0)).mapNotNull { a!!.optString(it).takeIf { s -> s.isNotBlank() } }

    /** The open messages, newest first (GET /api/admin/messages). */
    fun open(a: JSONArray): List<Message> = a.objects().filter { it.optString("status") == "open" }.map {
        Message(it.optLong("id"), it.optLong("at"), it.optString("name"), it.optString("email"), it.optString("subject"), it.optString("body"))
    }

    /** The lists from GET /api/admin/site/admins, as the website shows them: the owner's first, then ADMIN_EMAIL, then added. */
    fun admins(o: JSONObject): Admins {
        val built = strs(o.optJSONArray("builtIn")); val env = strs(o.optJSONArray("fromEnv")).filter { it !in built }
        val ph = o.optJSONObject("phones") ?: JSONObject()
        return Admins(
            built.map { Entry(it, "Owner", "email") } + env.map { Entry(it, "ADMIN_EMAIL", "email") } + strs(o.optJSONArray("added")).map { Entry(it, null, "email") },
            strs(ph.optJSONArray("builtIn")).map { Entry(it, "Owner", "phone") } + strs(ph.optJSONArray("added")).map { Entry(it, null, "phone") },
        )
    }

    fun validEmail(e: String) = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$").matches(e.trim())
    fun reply(m: Message): Uri = Uri.parse("mailto:" + Uri.encode(m.email) + "?subject=" + Uri.encode("Re: " + m.subject))
}

@Composable
fun SupportInboxScreen() {
    val app = LocalApp.current
    val ctx = LocalContext.current
    val act = rememberAction()
    val data = rememberLoaded(app.version) { AdminAsk.guarded { AdminPages.open(Api.arr("/admin/messages")) } }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Support inbox") { app.back() }
        val list = data.data
        when {
            list == null && data.error == null -> Box(Modifier.padding(20.dp)) { SkeletonRows(4) }
            list == null -> Box(Modifier.padding(20.dp)) { Problem(data.error ?: "", data::refresh) }
            list.isEmpty() -> Empty(Icons.Outlined.MarkEmailRead, "No open messages", "Messages members send from Help & support show here until you mark them done.")
            else -> LazyColumn(Modifier.fillMaxSize().navigationBarsPadding()) {
                item { ActionResult(act, Modifier.padding(horizontal = 20.dp)) }
                items(list, key = { it.id }) { m ->
                    Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
                        Text(m.subject.ifBlank { "(no subject)" }, style = MaterialTheme.typography.titleMedium)
                        Text("${m.name} · ${m.email} · ${Admin.date(m.at)}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                        Spacer(Modifier.height(8.dp))
                        Text(m.body, style = MaterialTheme.typography.bodyMedium)
                        Row(Modifier.padding(top = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            SoftButton("Reply by email", Modifier.weight(1f)) { runCatching { ctx.startActivity(Intent(Intent.ACTION_SENDTO, AdminPages.reply(m))) } }
                            SoftButton("Done", Modifier.weight(1f), tint = Pal.up) { act.run { AdminAsk.guarded { Api.post("/admin/messages/${m.id}") }; app.version++; "Marked done" } }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun AdminsScreen() {
    val app = LocalApp.current
    val act = rememberAction()
    val data = rememberLoaded(app.version) { AdminAsk.guarded { AdminPages.admins(Api.obj("/admin/site/admins")) } }
    var email by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var adding by remember { mutableStateOf<Pair<String, String>?>(null) }
    var removing by remember { mutableStateOf<AdminPages.Entry?>(null) }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Admins") { app.back() }
        val d = data.data
        when {
            d == null && data.error == null -> Box(Modifier.padding(20.dp)) { SkeletonRows(4) }
            d == null -> Box(Modifier.padding(20.dp)) { Problem(data.error ?: "", data::refresh) }
            else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
                ActionResult(act, Modifier.padding(horizontal = 20.dp))
                Section("Admin emails", "Signing in with any of these (password, Google or GitHub) opens Admin.", Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
                    for (e in d.emails) EntryRow(e) { removing = e }
                    Spacer(Modifier.height(8.dp))
                    Input(email, { email = it.trim() }, "Email", hint = "name@example.com")
                    SoftButton("Add admin", Modifier.fillMaxWidth().padding(top = 8.dp), enabled = AdminPages.validEmail(email)) { adding = "email" to email }
                }
                Section("Admin phones", "Sign in with a text-message code from these numbers (not shown on the sign-in page). Needs Twilio for real texts.", Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
                    for (p in d.phones) EntryRow(p) { removing = p }
                    Spacer(Modifier.height(8.dp))
                    Input(phone, { phone = it }, "Phone", hint = "845 555 1234")
                    SoftButton("Add phone", Modifier.fillMaxWidth().padding(top = 8.dp), enabled = phone.count { it.isDigit() } >= 10) { adding = "phone" to phone }
                }
                Text("Removing takes the address off the list; the account keeps admin until you change it in Users.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp))
            }
        }
    }
    adding?.let { (kind, v) ->
        AlertDialog(
            onDismissRequest = { adding = null },
            title = { Text("Make $v an admin?") },
            text = { Text("Anyone who signs in with this ${if (kind == "email") "address" else "number"} can open Admin: users, money settings and keys.") },
            confirmButton = { TextButton(onClick = { adding = null; act.run { AdminAsk.guarded { Api.post("/admin/site/admins", JSONObject().put(kind, v)) }; if (kind == "email") email = "" else phone = ""; app.version++; "Added" } }) { Text("Add admin", color = Pal.live) } },
            dismissButton = { TextButton(onClick = { adding = null }) { Text("Cancel") } },
        )
    }
    removing?.let { e ->
        AlertDialog(
            onDismissRequest = { removing = null },
            title = { Text("Remove ${e.value}?") },
            text = { Text("It comes off the admin list. An account that is already admin keeps it until you change it in Users.") },
            confirmButton = { TextButton(onClick = { removing = null; act.run { AdminAsk.guarded { Api.call("DELETE", "/admin/site/admins?${e.kind}=" + java.net.URLEncoder.encode(e.value, "UTF-8")) }; app.version++; "Removed" } }) { Text("Remove", color = Pal.down) } },
            dismissButton = { TextButton(onClick = { removing = null }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun EntryRow(e: AdminPages.Entry, onRemove: () -> Unit) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(e.value, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
        Spacer(Modifier.width(8.dp))
        if (e.builtIn != null) Tag(e.builtIn, Pal.muted) else TextButton(onClick = onRemove) { Text("Remove", color = Pal.down) }
    }
}

/**
 * Admin → Money & fees in the app (MOBILE-37 part 4; the website's admin-money in public/pages/admin-main.js plus the
 * money levers' figures from owner.js moneyExtras). It shows the figures and the bookkeeping lists, and records what
 * was done by hand (fee collected or waived, deposit transferred), each confirmed. Recording moves no money. Changing a
 * fee, Stripe or a plan stays on the website's page.
 */
object AdminMoney {
    data class Line(val id: Long, val email: String, val amount: Double, val memo: String, val at: Long)
    data class Processor(val name: String, val via: String, val cost: String, val on500: Double, val enabled: Boolean)
    data class Referrer(val email: String, val invited: Int, val paying: Int)
    data class Money(val mrr: Double, val feesDue: Double, val feesCollected: Double, val due: List<Line>, val transfers: List<Line>,
                     val processors: List<Processor>, val serviceFee: String, val serviceCollected: Double,
                     val stats: List<Pair<String, String>>, val leaders: List<Referrer>)

    private fun line(o: JSONObject) = Line(o.optLong("id"), o.optString("email"), o.num("amount") ?: 0.0, o.optString("memo").takeIf { it != "null" }.orEmpty(), o.optLong("at"))

    fun fee(percent: Double, fixed: Double) = "${Analyze.n(percent)}%" + if (fixed > 0) " + " + Fmt.money(fixed) else ""

    fun parse(s: JSONObject, m: JSONObject?): Money {
        val kinds = s.optJSONArray("byKind")?.objects().orEmpty()
        fun total(kind: String, status: String) = kinds.filter { it.optString("kind") == kind && it.optString("status") == status }.sumOf { it.num("total") ?: 0.0 }
        val df = s.optJSONObject("depositFee") ?: JSONObject()
        val st = m?.optJSONObject("stats")
        return Money(
            s.num("mrr") ?: 0.0, total("performance_fee", "due"), total("performance_fee", "collected"),
            s.optJSONArray("feesDue")?.objects().orEmpty().map(::line), s.optJSONArray("pendingTransfers")?.objects().orEmpty().map(::line),
            s.optJSONArray("payments")?.objects().orEmpty().map { Processor(it.optString("name"), it.optString("via"), it.optString("cost"), it.num("on500") ?: 0.0, it.optBoolean("enabled")) },
            fee(df.num("percent") ?: 0.0, df.num("fixed") ?: 0.0), df.num("collected") ?: 0.0,
            if (st == null) emptyList() else listOf(
                "Deposit fees collected" to Fmt.money(st.num("depositFees") ?: 0.0), "Partner commission (expected)" to Fmt.money(st.num("commissions") ?: 0.0),
                "Signups from referrals" to (st.optInt("referredSignups")).toString(), "Referred and paying" to st.optInt("referredPaying").toString(),
            ),
            m?.optJSONArray("leaders")?.objects().orEmpty().map { Referrer(it.optString("email"), it.optInt("invited"), it.optInt("paying")) },
        )
    }
}

@Composable
fun AdminMoneyScreen() {
    val app = LocalApp.current
    val act = rememberAction()
    val data = rememberLoaded(app.version) { AdminAsk.guarded { AdminMoney.parse(Api.obj("/admin/summary"), runCatching { Api.obj("/admin/site/money") }.getOrNull()) } }
    var ask by remember { mutableStateOf<Triple<String, String, suspend () -> String>?>(null) }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Money & fees") { app.back() }
        val d = data.data
        when {
            d == null && data.error == null -> Box(Modifier.padding(20.dp)) { SkeletonRows(5) }
            d == null -> Box(Modifier.padding(20.dp)) { Problem(data.error ?: "", data::refresh) }
            else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
                ActionResult(act, Modifier.padding(horizontal = 20.dp))
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
                    Stats(listOf("Monthly recurring revenue" to Fmt.money(d.mrr), "Performance fees due" to Fmt.money(d.feesDue), "Performance fees collected" to Fmt.money(d.feesCollected)))
                    SoftButton("Assess performance fees now", Modifier.fillMaxWidth().padding(top = 10.dp)) {
                        ask = Triple("Assess performance fees now?", "Works out each account's performance fee and adds it to Fees due. Nothing is charged from here.") {
                            val r = AdminAsk.guarded { (Api.call("POST", "/admin/assess-fees", JSONObject()) as? JSONArray ?: JSONArray()) }
                            app.version++; "Assessed ${r.length()} accounts, ${Fmt.money(r.objects().sumOf { it.num("fee") ?: 0.0 })} in new fees"
                        }
                    }
                }
                Section("Fees due", modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    if (d.due.isEmpty()) Text("None", color = Pal.muted)
                    for (l in d.due) Column(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(l.email, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                            Text(Fmt.money(l.amount), style = MaterialTheme.typography.titleSmall.merge(Num))
                        }
                        if (l.memo.isNotBlank()) Text(l.memo, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
                            SoftButton("Collected", Modifier.weight(1f), tint = Pal.up) { ask = Triple("Mark ${Fmt.money(l.amount)} collected?", "Records that you collected this fee from ${l.email}. No money moves from here.") { ledger(l.id, "collected"); app.version++; "Marked collected" } }
                            SoftButton("Waive", Modifier.weight(1f), tint = Pal.muted) { ask = Triple("Waive ${Fmt.money(l.amount)}?", "${l.email} will not owe this fee.") { ledger(l.id, "waived"); app.version++; "Waived" } }
                        }
                    }
                }
                Section("Card deposits awaiting brokerage transfer", modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    if (d.transfers.isEmpty()) Text("None", color = Pal.muted)
                    for (l in d.transfers) Row(Modifier.fillMaxWidth().padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(l.email, style = MaterialTheme.typography.bodyMedium)
                            Text("${Fmt.money(l.amount)} · ${Admin.date(l.at)}", style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted)
                        }
                        TextButton(onClick = { ask = Triple("Mark ${Fmt.money(l.amount)} transferred?", "Records that you sent this deposit from ${l.email} to their brokerage account. No money moves from here.") { ledger(l.id, "transferred"); app.version++; "Marked transferred" } }) { Text("Mark transferred") }
                    }
                }
                if (d.stats.isNotEmpty()) Section("Money levers", "Change the fees and referral rewards on the website's page.", Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    Stats(d.stats)
                }
                Section("Payment processors", "What each way of taking a \$500 deposit costs you. Your service fee: ${d.serviceFee} · collected so far ${Fmt.money(d.serviceCollected)}.", Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    for (p in d.processors) Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(p.name, style = MaterialTheme.typography.bodyMedium)
                            Text("${p.via} · ${p.cost} · ${Fmt.money(p.on500)} on \$500", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                        }
                        Tag(if (p.enabled) "On" else "Not set up", if (p.enabled) Pal.up else Pal.muted)
                    }
                }
                if (d.leaders.isNotEmpty()) Section("Top referrers", "Thank your best referrers personally; a free month of Pro costs you little and brings more friends.", Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    for (r in d.leaders) Row(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                        Text(r.email, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                        Text("${r.invited} invited · ${r.paying} paying", style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted)
                    }
                }
                SoftButton("Fees, Stripe and plans on the website", Modifier.padding(horizontal = 20.dp, vertical = 12.dp).fillMaxWidth(), tint = Pal.muted) { app.open(Screen.Web("/app#/admin-money")) }
                Spacer(Modifier.height(24.dp))
            }
        }
    }
    ask?.let { (title, text, run) ->
        AlertDialog(
            onDismissRequest = { ask = null },
            title = { Text(title) }, text = { Text(text) },
            confirmButton = { TextButton(onClick = { ask = null; act.run { run() } }) { Text("Confirm") } },
            dismissButton = { TextButton(onClick = { ask = null }) { Text("Cancel") } },
        )
    }
}

private suspend fun ledger(id: Long, status: String) { AdminAsk.guarded { Api.post("/admin/ledger/$id", JSONObject().put("status", status)) } }

/** EMAIL-01's switch (the website's Admin → Users card, GET and PUT /admin/email-confirm). Off until the owner turns it on here or there. */
object EmailConfirm {
    data class State(val on: Boolean, val working: Boolean, val missing: String?, val waiting: Int, val title: String, val name: String, val about: String)
    fun parse(d: JSONObject) = State(d.optBoolean("on"), d.optBoolean("working"), d.optString("missing").takeIf { it.isNotBlank() && it != "null" }, d.optInt("waiting"),
        d.optString("title", "Confirm email at sign-up"), d.optString("name", "New members must confirm their email"), d.optString("about"))
}

@Composable
internal fun EmailConfirmCard() {
    val got = rememberLoaded("email-confirm") { AdminAsk.guarded { EmailConfirm.parse(Api.obj("/admin/email-confirm")) } }
    val act = rememberAction()
    val x = got.data
    got.error?.let { if (x == null) Banner("Email confirmation switch: $it", Pal.down, Modifier.padding(horizontal = 20.dp)) }
    if (x != null) Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
        Text(x.title, style = MaterialTheme.typography.titleSmall)
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
            Text(x.name, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
            androidx.compose.material3.Switch(x.on, enabled = !act.busy, onCheckedChange = { on ->
                act.run { got.data = AdminAsk.guarded { EmailConfirm.parse(Api.call("PUT", "/admin/email-confirm", JSONObject().put("on", on)) as? JSONObject ?: JSONObject()) }; if (on) "On. A test email is on its way to you." else "Off" }
            })
        }
        if (x.about.isNotBlank()) Text(x.about, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        x.missing?.let { Banner(it, Pal.live) }
        if (x.on && !x.working) Banner("It is on, but email isn't working, so nobody is asked right now.", Pal.live)
        if (x.waiting > 0) Text("${x.waiting} waiting to confirm", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        ActionResult(act)
    }
}
