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
