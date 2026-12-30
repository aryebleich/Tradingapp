package com.brightolio.app

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
import androidx.compose.material.icons.outlined.PersonSearch
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/**
 * The owner's Admin in the app (MOBILE-37): every group and page of the website's Admin menu (ADMIN_GROUPS and
 * BIZ_NAV in public/app.js), with the Overview and Users drawn natively and the rest opening the website's page
 * inside the app, signed in. Only shown to admins; the server checks admin rights on every call.
 *
 * SEC-27: the server may answer an Admin call with 403 and a security question (src/admin/adminquestions.js).
 * The app asks it the same way the website does (AdminAsk), sends the answer (POST
 * /api/admin/secret-questions/answer) and tries the call once more. Every word of the question comes from the server.
 */
object Admin {
    data class Page(val key: String, val title: String)
    data class Group(val title: String, val pages: List<Page>)

    /** The website's Admin menu, in its order (public/app.js ADMIN_GROUPS and BIZ_NAV). */
    val GROUPS = listOf(
        Group("People", listOf(Page("admin", "Overview"), Page("admin-users", "Users"), Page("admin-admins", "Admins"), Page("admin-support", "Support inbox"),
            Page("admin-brokerage", "Brokerage accounts"), Page("admin-email", "Email"), Page("admin-comms", "Calls, texts & email"), Page("admin-phone", "Phone line"), Page("admin-phoneaccts", "Phone & text accounts"))),
        Group("Money", listOf(Page("admin-money", "Money & fees"), Page("admin-prices", "Prices"), Page("admin-giving", "Giving"), Page("admin-sponsored", "Sponsored news"), Page("admin-upgrades", "Upgrades"))),
        Group("Site & content", listOf(Page("admin-readme", "Overview"), Page("admin-sections", "Sections"), Page("admin-seo", "SEO"), Page("admin-strategies", "Original strategies"), Page("admin-trust", "Trust"))),
        Group("Technical", listOf(Page("admin-agents", "AI team"), Page("admin-ai", "AI & privacy"), Page("admin-routing", "Routing"), Page("admin-keys", "Keys"), Page("admin-security", "Security (and security questions)"),
            Page("admin-data", "Market data"), Page("admin-hosting", "Hosting"), Page("admin-database", "Database"), Page("admin-analytics", "Analytics"), Page("admin-setup", "Setup"))),
        Group("My business", listOf(Page("business", "Business dashboard"), Page("bizbooks", "Business Books"), Page("bizbank", "Transactions & tax year"), Page("bizinvest", "Investments"), Page("bizpending", "Pending receipts"), Page("invoices", "Invoices & payments"), Page("books", "Bookkeeping"), Page("bank", "Bank & receipts"),
            Page("inventory", "Inventory"), Page("payroll", "Payroll"), Page("bizreports", "Financial reports"))),
    )

    /** The Admin pages the app draws itself. */
    fun screenOf(key: String): Screen? = when (key) {
        "admin" -> Screen.Admin; "admin-users" -> Screen.AdminUsers; "admin-support" -> Screen.SupportInbox; "admin-admins" -> Screen.Admins; "admin-money" -> Screen.AdminMoney; else -> null
    }

    data class Overview(val mrr: Double, val arr: Double, val revenue30: Double, val conversion: Double, val users: Int, val openSupport: Int, val pendingTransfers: Int,
                        val funnel: List<Pair<String, Int>>)
    data class User(val id: Long, val email: String, val nickname: String, val plan: String, val role: String, val twoFactor: Boolean, val phone: Boolean,
                    val google: Boolean, val github: Boolean, val joined: Long)
    /** One account's line in the account check (ACCT-01/02): real person, tester, bot or not sure, and app or website. */
    data class Check(val label: String, val labelText: String, val made: String, val how: String, val why: List<String>, val lastSignIn: Long?)
    data class Safety(val email: String, val role: String, val facts: List<String>, val look: List<String>)
    data class CheckAll(val about: String, val stats: List<Pair<String, String>>, val filters: List<Pair<String, String>>, val rows: Map<Long, Check>, val safetyTitle: String, val safetyOk: String, val safety: List<Safety>)
    data class Pnl(val email: String, val equity: Double, val today: Double, val open: Double, val realized: Double, val total: Double, val error: String?)
    data class PnlAll(val count: Int, val equity: Double, val today: Double, val open: Double, val realized: Double, val total: Double, val users: List<Pnl>)

    private fun objs(a: JSONArray?) = if (a == null) emptyList() else (0 until a.length()).mapNotNull { a.optJSONObject(it) }
    private fun strs(a: JSONArray?) = if (a == null) emptyList() else (0 until a.length()).map { a.optString(it) }
    private fun pairs(a: JSONArray?) = if (a == null) emptyList() else (0 until a.length()).mapNotNull { a.optJSONArray(it) }.map { it.optString(0) to it.optString(1) }
    private fun JSONObject.d(k: String) = optDouble(k, 0.0).takeUnless { it.isNaN() } ?: 0.0
    private fun JSONObject.yes(k: String) = optBoolean(k) || optInt(k) == 1

    fun overview(summary: JSONObject, messages: JSONArray?): Overview {
        val f = summary.optJSONObject("funnel") ?: JSONObject()
        return Overview(f.d("mrr"), f.d("arr"), f.d("revenue30"), f.d("conversion"), summary.optJSONArray("users")?.length() ?: 0,
            objs(messages).count { it.optString("status") == "open" }, summary.optJSONArray("pendingTransfers")?.length() ?: 0,
            listOf("Signed up" to f.optInt("signups"), "Connected a brokerage" to f.optInt("connected"), "Placed a trade" to f.optInt("traded"), "In free trial" to f.optInt("trialing"), "Paying" to f.optInt("paying")))
    }

    fun users(summary: JSONObject): List<User> = objs(summary.optJSONArray("users")).map {
        User(it.optLong("id"), it.optString("email"), it.optString("nickname"), it.optString("plan", "free"), it.optString("role", "user"), it.yes("totp_enabled"), it.yes("phone_verified"),
            it.yes("google"), it.yes("github"), it.optLong("created_at"))
    }

    fun check(o: JSONObject): CheckAll = CheckAll(
        o.optString("about"),
        pairs(o.optJSONArray("stats")),
        pairs(o.optJSONArray("filters")),
        objs(o.optJSONArray("rows")).associate { it.optLong("id") to Check(it.optString("label"), it.optString("labelText"), it.optString("made"), it.optString("how"), strs(it.optJSONArray("why")), it.optLong("lastSignIn").takeIf { t -> t > 0 }) },
        o.optString("safetyTitle", "Admin and Google accounts"), o.optString("safetyOk", "Nothing to look at"),
        objs(o.optJSONArray("safety")).map { Safety(it.optString("email"), it.optString("role"), strs(it.optJSONArray("facts")), strs(it.optJSONArray("look"))) },
    )

    fun pnl(o: JSONObject): PnlAll = PnlAll(o.optInt("count"), o.d("equity"), o.d("today"), o.d("open"), o.d("realized"), o.d("total"),
        objs(o.optJSONArray("users")).map { Pnl(it.optString("email"), it.d("equity"), it.d("today"), it.d("open"), it.d("realized"), it.d("total"), it.optString("error").ifBlank { null }) })

    /** The search box of Admin → Users: email, nickname, the check's label and app or website, plan and role. */
    fun matches(u: User, c: Check?, q: String): Boolean {
        val words = q.trim().lowercase().split(Regex("\\s+")).filter { it.isNotBlank() }
        if (words.isEmpty()) return true
        val hay = listOf(u.email, u.nickname, u.plan, u.role, c?.labelText.orEmpty(), c?.made.orEmpty(), c?.how.orEmpty(), if (u.role == "admin") "admin" else "").joinToString(" ").lowercase()
        return words.all { it in hay }
    }

    fun filter(list: List<User>, checks: Map<Long, Check>, q: String, label: String): List<User> =
        list.filter { u -> (label.isBlank() || checks[u.id]?.label == label) && matches(u, checks[u.id], q) }

    /** A server time (milliseconds) as "Dec 25, 2026". */
    fun date(ms: Long): String = if (ms <= 0) "-" else java.time.Instant.ofEpochMilli(ms).atZone(java.time.ZoneId.systemDefault()).toLocalDate().format(java.time.format.DateTimeFormatter.ofPattern("MMM d, yyyy", java.util.Locale.US))

    fun planName(p: String) = mapOf("free" to "Starter", "pro" to "Pro", "elite" to "Elite", "ultimate" to "Ultimate")[p] ?: p.replaceFirstChar { it.uppercase() }
}

/** SEC-27: the security question in front of Admin. One question at a time; calls that arrive together wait for the same answer. */
object AdminAsk {
    data class Q(val title: String, val question: String, val label: String, val ok: String, val cancel: String, val note: String)
    var pending by mutableStateOf<Q?>(null)
    private var wait: CompletableDeferred<Boolean>? = null

    fun questionOf(e: ApiException): Q? = e.data?.optJSONObject("adminQuestion")?.takeIf { e.status == 403 }?.let {
        Q(it.optString("title", "Open Admin"), it.optString("question"), it.optString("label", "Your answer"), it.optString("ok", "Continue"), it.optString("cancel", "Cancel"), it.optString("note"))
    }

    /** Runs [block]; when the server asks the security question first, asks it and runs [block] once more. */
    suspend fun <T> guarded(block: suspend () -> T): T = try { block() } catch (e: ApiException) {
        val q = questionOf(e) ?: throw e
        val d = synchronized(this) { wait ?: CompletableDeferred<Boolean>().also { wait = it; pending = q } }
        if (!d.await()) throw ApiException("Admin needs your security answer.", 403)
        block()
    }

    suspend fun answer(text: String) { Api.post("/admin/secret-questions/answer", JSONObject().put("answer", text)); finish(true) }
    fun cancel() = finish(false)
    private fun finish(ok: Boolean) = synchronized(this) { wait?.complete(ok); wait = null; pending = null }
}

/** The question dialog; put once on each Admin screen. */
@Composable
fun AdminAskHost() {
    val q = AdminAsk.pending ?: return
    val scope = rememberCoroutineScope()
    var text by remember(q) { mutableStateOf("") }
    var err by remember(q) { mutableStateOf<String?>(null) }
    var busy by remember(q) { mutableStateOf(false) }
    AlertDialog(
        onDismissRequest = { AdminAsk.cancel() },
        title = { Text(q.title) },
        text = {
            Column {
                Text(q.question, style = MaterialTheme.typography.bodyLarge)
                Spacer(Modifier.height(10.dp))
                Input(text, { text = it; err = null }, q.label, secret = true)
                err?.let { Text(it, color = Pal.down, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp)) }
                if (q.note.isNotBlank()) Text(q.note, color = Pal.muted, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 8.dp))
                Text("Forgot it? Confirm with Google on the website (Admin there), then come back.", color = Pal.faint, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp))
            }
        },
        confirmButton = {
            TextButton(enabled = text.isNotBlank() && !busy, onClick = {
                busy = true
                scope.launch { try { AdminAsk.answer(text) } catch (e: ApiException) { err = e.message; text = "" } finally { busy = false } }
            }) { Text(q.ok) }
        },
        dismissButton = { TextButton(onClick = { AdminAsk.cancel() }) { Text(q.cancel) } },
    )
}

@Composable
fun AdminScreen() {
    val app = LocalApp.current
    val data = rememberLoaded(app.version) { AdminAsk.guarded { Admin.overview(Api.obj("/admin/summary"), runCatching { Api.arr("/admin/messages") }.getOrNull()) } }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Admin") { app.back() }
        PullToRefreshBox(isRefreshing = data.busy && data.data != null, onRefresh = data::refresh, modifier = Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize()) {
                item {
                    val o = data.data
                    when {
                        o == null && data.error == null -> Box(Modifier.padding(20.dp)) { SkeletonRows(3) }
                        o == null -> Box(Modifier.padding(20.dp)) { Problem(data.error ?: "", data::refresh) }
                        else -> {
                            Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
                                Text("Revenue", style = MaterialTheme.typography.titleSmall)
                                Row(Modifier.padding(top = 8.dp)) {
                                    AdminStat("Monthly recurring", Fmt.money(o.mrr), Modifier.weight(1f))
                                    AdminStat("Annual run rate", Fmt.money(o.arr), Modifier.weight(1f))
                                }
                                Row(Modifier.padding(top = 8.dp)) {
                                    AdminStat("Last 30 days", Fmt.money(o.revenue30), Modifier.weight(1f))
                                    AdminStat("Signup → paying", "${o.conversion}%", Modifier.weight(1f))
                                }
                            }
                            Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
                                Row {
                                    AdminStat("Users", o.users.toString(), Modifier.weight(1f))
                                    AdminStat("Open support", o.openSupport.toString(), Modifier.weight(1f).pressable(label = "Support inbox") { app.open(Screen.SupportInbox) }, if (o.openSupport > 0) Pal.live else null)
                                    AdminStat("To transfer", o.pendingTransfers.toString(), Modifier.weight(1f).pressable(label = "Money & fees") { app.open(Screen.AdminMoney) })
                                }
                                Spacer(Modifier.height(10.dp))
                                o.funnel.forEach { (k, v) ->
                                    Row(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
                                        Text(k, style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.weight(1f))
                                        Text(v.toString(), style = MaterialTheme.typography.bodyMedium.merge(Num))
                                    }
                                }
                            }
                        }
                    }
                }
                Admin.GROUPS.forEach { g ->
                    item { SectionTitle(g.title, Modifier.padding(horizontal = 20.dp).padding(top = 10.dp)) }
                    item {
                        Glass(Modifier.padding(horizontal = 20.dp, vertical = 4.dp).fillMaxWidth(), padding = 12.dp) {
                            g.pages.forEach { p ->
                                val native = Admin.screenOf(p.key)
                                ListRow(p.title, if (native != null) "In the app" else "Website page in the app", onClick = {
                                    if (native != null) app.open(native) else app.open(Screen.Web("/app#/${p.key}"))
                                }) {
                                    if (native != null) Tag("App", MaterialTheme.colorScheme.primary)
                                    else Icon(Icons.AutoMirrored.Outlined.OpenInNew, null, tint = Pal.faint)
                                }
                            }
                            if (g.title == "People") ListRow("App errors (crash reports)", "In the app", onClick = { app.open(Screen.AppErrors) }) { Tag("App", MaterialTheme.colorScheme.primary) }
                        }
                    }
                }
                item { Spacer(Modifier.height(24.dp)) }
            }
        }
    }
    AdminAskHost()
}

@Composable
private fun AdminStat(k: String, v: String, modifier: Modifier, tint: Color? = null) {
    Column(modifier) {
        Text(k, style = MaterialTheme.typography.labelMedium, color = Pal.faint, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(v, style = MaterialTheme.typography.titleMedium.merge(Num), color = tint ?: MaterialTheme.colorScheme.onSurface, maxLines = 1)
    }
}

@Composable
fun AdminUsersScreen() {
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    val users = rememberLoaded(app.version) { AdminAsk.guarded { Admin.users(Api.obj("/admin/summary")) } }
    val check = rememberLoaded(app.version) { AdminAsk.guarded { Admin.check(Api.obj("/admin/users/check")) } }
    var q by rememberSaveable { mutableStateOf("") }
    var label by rememberSaveable { mutableStateOf("") }
    var open by rememberSaveable { mutableStateOf<Long?>(null) }
    var showCheck by rememberSaveable { mutableStateOf(false) }
    var pnl by remember { mutableStateOf<Admin.PnlAll?>(null) }
    var pnlBusy by remember { mutableStateOf(false) }
    var note by remember { mutableStateOf<String?>(null) }
    var err by remember { mutableStateOf<String?>(null) }
    var confirm by remember { mutableStateOf<Pair<Admin.User, String>?>(null) }
    val me = app.user.optString("email")

    fun act(u: Admin.User, what: String) {
        err = null; note = null
        scope.launch {
            try {
                AdminAsk.guarded {
                    when (what) {
                        "admin" -> Api.post("/admin/users/${u.id}", JSONObject().put("role", "admin"))
                        "user" -> Api.post("/admin/users/${u.id}", JSONObject().put("role", "user"))
                        "signout" -> Api.post("/admin/users/${u.id}/signout")
                    }
                }
                note = when (what) { "admin" -> "${u.email} is now an admin."; "user" -> "Admin access removed from ${u.email}."; else -> "${u.email} is signed out everywhere." }
                users.refresh(); check.refresh()
            } catch (e: ApiException) { err = e.message }
        }
    }

    Column(Modifier.fillMaxSize()) {
        BackHeader("Users") { app.back() }
        Input(q, { q = it }, "Search email, nickname, bot, app…", Modifier.padding(horizontal = 20.dp))
        val c = check.data
        if (c != null && c.filters.isNotEmpty()) Row(Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            c.filters.forEach { (k, t) -> Pill(t, label == k) { label = k } }
        }
        Banner(note, Pal.up, Modifier.padding(horizontal = 20.dp))
        Banner(err, Pal.down, Modifier.padding(horizontal = 20.dp))
        PullToRefreshBox(isRefreshing = users.busy && users.data != null, onRefresh = { users.refresh(); check.refresh() }, modifier = Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize()) {
                item {
                    Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth().animateContentSize()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Account check", style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                            TextButton(onClick = { showCheck = !showCheck }) { Text(if (showCheck) "Hide" else "Check accounts") }
                        }
                        if (showCheck) when {
                            c == null && check.error == null -> MiniSpinner()
                            c == null -> Text(check.error ?: "", color = Pal.down, style = MaterialTheme.typography.bodySmall)
                            else -> {
                                Text(c.about, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                FlowRow(Modifier.padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    c.stats.forEach { (k, v) -> AdminStat(k, v, Modifier) }
                                }
                                Text(c.safetyTitle, style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 6.dp))
                                val needs = c.safety.filter { it.look.isNotEmpty() }
                                if (needs.isEmpty()) Text(c.safetyOk, style = MaterialTheme.typography.bodySmall, color = Pal.up)
                                c.safety.forEach { s ->
                                    Column(Modifier.padding(top = 8.dp)) {
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            Text(s.email, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Tag(s.role, Pal.muted)
                                        }
                                        if (s.facts.isNotEmpty()) Text(s.facts.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = Pal.faint)
                                        s.look.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall, color = Pal.live) }
                                    }
                                }
                            }
                        }
                    }
                }
                item { EmailConfirmCard() }
                item {
                    Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth().animateContentSize()) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Real-money results across users", style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                            if (pnlBusy) MiniSpinner() else TextButton(onClick = {
                                pnlBusy = true; err = null
                                scope.launch { try { pnl = AdminAsk.guarded { Admin.pnl(Api.obj("/admin/users/live-pnl")) } } catch (e: ApiException) { err = e.message } finally { pnlBusy = false } }
                            }) { Text("Load live P&L") }
                        }
                        val p = pnl
                        if (p == null) Text("Totals of every user's connected real-money accounts: open and realized P&L, today's change and equity. Read only.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                        else {
                            Row(Modifier.padding(top = 6.dp)) {
                                AdminStat("Users", p.count.toString(), Modifier.weight(1f))
                                AdminStat("Equity", Fmt.money(p.equity), Modifier.weight(1f))
                                AdminStat("Today", Fmt.signed(p.today), Modifier.weight(1f), if (p.today >= 0) Pal.up else Pal.down)
                            }
                            Row(Modifier.padding(top = 6.dp)) {
                                AdminStat("Open P&L", Fmt.signed(p.open), Modifier.weight(1f), if (p.open >= 0) Pal.up else Pal.down)
                                AdminStat("Realized", Fmt.signed(p.realized), Modifier.weight(1f), if (p.realized >= 0) Pal.up else Pal.down)
                                AdminStat("Total", Fmt.signed(p.total), Modifier.weight(1f), if (p.total >= 0) Pal.up else Pal.down)
                            }
                            p.users.take(20).forEach { r ->
                                Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                                    Text(r.email, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(r.error ?: Fmt.signed(r.total), style = MaterialTheme.typography.bodySmall.merge(Num), color = if (r.error != null) Pal.faint else if (r.total >= 0) Pal.up else Pal.down)
                                }
                            }
                        }
                    }
                }
                val list = users.data
                when {
                    list == null && users.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(6) } }
                    list == null -> item { Box(Modifier.padding(20.dp)) { Problem(users.error ?: "", users::refresh) } }
                    else -> {
                        val shown = Admin.filter(list, c?.rows.orEmpty(), q, label)
                        item { Text("${shown.size} of ${list.size} accounts", style = MaterialTheme.typography.labelMedium, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) }
                        if (shown.isEmpty()) item { Empty(Icons.Outlined.PersonSearch, "No accounts match", "Try another search or filter.") }
                        items(shown, key = { it.id }) { u ->
                            val k = c?.rows?.get(u.id)
                            Glass(Modifier.padding(horizontal = 20.dp, vertical = 4.dp).fillMaxWidth().animateContentSize(), padding = 14.dp) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text(u.email, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(listOfNotNull(u.nickname.ifBlank { null }, Admin.planName(u.plan), if (u.twoFactor) "2FA" else null, if (u.google) "Google" else null, "joined ${Admin.date(u.joined)}").joinToString(" · "),
                                            style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                    TextButton(onClick = { open = if (open == u.id) null else u.id }) { Text(if (open == u.id) "Less" else "Details") }
                                }
                                Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    if (u.role == "admin") Tag("Admin", MaterialTheme.colorScheme.primary)
                                    if (k != null) {
                                        Tag(k.labelText, when (k.label) { "real" -> Pal.up; "test", "bot" -> Pal.live; else -> Pal.muted })
                                        if (k.made.isNotBlank()) Tag(k.made, Pal.muted)
                                    }
                                }
                                if (open == u.id) UserDetails(u, k, isMe = u.email.equals(me, ignoreCase = true), onAct = { what -> confirm = u to what })
                            }
                        }
                        item {
                            Text("Changing a plan, deleting an account and the full table are on the website's Users page.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp, vertical = 10.dp))
                            SoftButton("Open Users on the website", Modifier.padding(horizontal = 20.dp).fillMaxWidth(), tint = Pal.muted) { app.open(Screen.Web("/app#/admin-users")) }
                            Spacer(Modifier.height(24.dp))
                        }
                    }
                }
            }
        }
    }
    confirm?.let { (u, what) ->
        AlertDialog(
            onDismissRequest = { confirm = null },
            title = { Text(when (what) { "admin" -> "Make ${u.email} an admin?"; "user" -> "Remove admin access?"; else -> "Sign out everywhere?" }) },
            text = { Text(when (what) {
                "admin" -> "They will see and change everything in Admin: members, prices, keys and money settings. Only do this for someone you trust."
                "user" -> "${u.email} keeps the account but loses Admin."
                else -> "Every session of ${u.email} ends, on every phone and browser. They can sign in again."
            }) },
            confirmButton = { TextButton(onClick = { confirm = null; act(u, what) }) { Text(when (what) { "admin" -> "Make admin"; "user" -> "Remove admin"; else -> "Sign out everywhere" }, color = Pal.live) } },
            dismissButton = { TextButton(onClick = { confirm = null }) { Text("Cancel") } },
        )
    }
    AdminAskHost()
}

@Composable
private fun UserDetails(u: Admin.User, k: Admin.Check?, isMe: Boolean, onAct: (String) -> Unit) {
    val d = rememberLoaded(u.id) { AdminAsk.guarded { Api.obj("/admin/users/${u.id}") } }
    var p by remember(u.id) { mutableStateOf<JSONObject?>(null) }
    val scope = rememberCoroutineScope()
    Column(Modifier.padding(top = 10.dp)) {
        if (k != null && k.why.isNotEmpty()) Text("Why \"${k.labelText}\": ${k.why.joinToString(". ")}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        if (k != null) Text("Signed up with ${k.how}" + (k.lastSignIn?.let { " · last sign-in ${Admin.date(it)}" } ?: ""), style = MaterialTheme.typography.bodySmall, color = Pal.faint)
        val o = d.data
        when {
            o == null && d.error == null -> MiniSpinner()
            o == null -> Text(d.error ?: "", color = Pal.down, style = MaterialTheme.typography.bodySmall)
            else -> {
                val accts = (0 until (o.optJSONArray("accounts")?.length() ?: 0)).mapNotNull { o.optJSONArray("accounts")?.optJSONObject(it) }
                val paper = o.optJSONObject("paper")
                Text(listOfNotNull(
                    "Plan ${Admin.planName(o.optString("plan"))}${o.optString("plan_status").takeIf { it.isNotBlank() && it != "null" }?.let { " ($it)" } ?: ""}",
                    "${o.optInt("sessions")} sessions",
                    if (o.optInt("phone_verified") == 1) "phone checked" else null,
                    if (!o.isNull("credits")) "${o.optInt("credits")} AI credits" else null,
                ).joinToString(" · "), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp))
                if (accts.isNotEmpty()) Text("Accounts: " + accts.joinToString { it.optString("name") + if (it.optBoolean("live")) " (real money)" else "" }, style = MaterialTheme.typography.bodySmall)
                if (paper != null) Text("Practice: ${Fmt.money(paper.optDouble("equity"))} · ${paper.optInt("positions")} positions", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                if (accts.any { it.optBoolean("live") }) {
                    val r = p
                    if (r == null) TextButton(onClick = { scope.launch { p = runCatching { AdminAsk.guarded { Api.obj("/admin/users/${u.id}/pnl") } }.getOrNull() } }) { Text("Real-money P&L") }
                    else Text("Real money: equity ${Fmt.money(r.optDouble("equity"))} · open ${Fmt.signed(r.optDouble("open"))} · realized ${Fmt.signed(r.optDouble("realized"))}", style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (u.role == "admin") { if (!isMe) SoftButton("Remove admin", Modifier.weight(1f), tint = Pal.muted) { onAct("user") } }
            else SoftButton("Make admin", Modifier.weight(1f), tint = Pal.muted) { onAct("admin") }
            if (!isMe) SoftButton("Sign out everywhere", Modifier.weight(1f), tint = Pal.muted) { onAct("signout") }
        }
    }
}
