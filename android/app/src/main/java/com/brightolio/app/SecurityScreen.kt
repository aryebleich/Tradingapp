package com.brightolio.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Devices
import androidx.compose.material.icons.automirrored.outlined.OpenInNew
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
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.json.JSONObject

/** The password rule the server checks (src/core/auth.js validPassword): 10+ characters with upper, lower and a digit. */
object Security {
    fun strong(p: String) = p.length >= 10 && p.any(Char::isUpperCase) && p.any(Char::isLowerCase) && p.any(Char::isDigit)

    /** A short device name from a browser or app user agent. */
    fun device(ua: String): String = when {
        ua.contains("BrightolioApp") -> "Brightolio app" + (Regex("Android [\\d.]+").find(ua)?.value?.let { " · $it" } ?: "")
        ua.contains("iPhone") -> "iPhone"
        ua.contains("iPad") -> "iPad"
        ua.contains("Android") -> "Android browser"
        ua.contains("Mac OS X") -> "Mac"
        ua.contains("Windows") -> "Windows"
        ua.contains("Linux") -> "Linux"
        ua.isBlank() -> "Unknown device"
        else -> ua.take(40)
    }
}

/**
 * Account & security, in the app: email and sign-in methods, password, two-factor sign-in, the devices
 * that are signed in, and deleting the account (Google Play asks that this works inside the app).
 */
@Composable
fun SecurityScreen() {
    val app = LocalApp.current
    val u = app.user
    val sessions = rememberLoaded("sess", app.version) { Api.arr("/auth/sessions").objects() }
    var deleting by remember { mutableStateOf(false) }
    suspend fun refreshMe() { Api.obj("/auth/me").optJSONObject("user")?.let { app.user = it } }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
        BackHeader("Account & security") { app.back() }
        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Section("Your account") {
                val email = u.optString("email").takeUnless { it.isBlank() || it.endsWith("@phone.invalid") }
                Line("Email", email ?: "None")
                Line("Phone", u.optString("phone").takeIf { it.isNotBlank() && it != "null" } ?: "None")
                Line("Sign-in", listOfNotNull("Password".takeIf { u.optBoolean("hasPassword") }, "Google".takeIf { u.optBoolean("google") }, "GitHub".takeIf { u.optBoolean("github") }, "Phone".takeIf { u.optBoolean("phoneVerified") }).joinToString(", ").ifBlank { "-" })
                Line("Plan", u.optString("plan").ifBlank { "free" }.replaceFirstChar { it.uppercase() })
            }
            PasswordCard(u.optBoolean("hasPassword")) { refreshMe() }
            TwoStep.notice(u)?.let { Banner(it, Pal.live) }
            TwoFactorCard(u.optBoolean("totpEnabled"), u.optBoolean("hasPassword")) { refreshMe() }
            Section("Signed-in devices", "Sign out a device you don't recognise. Scheduled orders and alerts keep running.") {
                val list = sessions.data
                if (list == null) SkeletonRows(2)
                else for (s in list) {
                    val act = rememberAction()
                    ListRow(
                        Security.device(s.optString("ua")), "${s.optString("ip")} · ${Fmt.ago(Parse.time(s.opt("createdAt")))}",
                        leading = { androidx.compose.material3.Icon(Icons.Outlined.Devices, null, tint = MaterialTheme.colorScheme.primary) },
                    ) {
                        if (s.optBoolean("current")) Tag("This device", Pal.up)
                        else SoftButton("Sign out", enabled = !act.busy) { act.run { Api.call("DELETE", "/auth/sessions/" + s.optString("id")); sessions.refresh(); null } }
                    }
                }
                Spacer(Modifier.height(8.dp))
                val all = rememberAction()
                SoftButton("Sign out everywhere", Modifier.fillMaxWidth(), tint = Pal.down, enabled = !all.busy) {
                    all.run { runCatching { Api.post("/auth/sessions/signout-all") }; app.onSignOut(); null }
                }
            }
            Section("Delete account", "Permanently deletes your Brightolio account and the data we keep. Your money at a connected broker stays there.") {
                SoftButton("Delete my account", Modifier.fillMaxWidth(), tint = Pal.down) { deleting = true }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
    if (deleting) DeleteDialog(u) { deleting = false }
}

@Composable
private fun Line(k: String, v: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        Text(k, style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.weight(0.35f))
        Text(v, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(0.65f), maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun PasswordCard(has: Boolean, onDone: suspend () -> Unit) {
    var open by remember { mutableStateOf(false) }
    var cur by remember { mutableStateOf("") }
    var next by remember { mutableStateOf("") }
    val act = rememberAction()
    Section(if (has) "Password" else "Add a password", if (has) "Changing it signs out your other devices." else "Sign in with your email too, not only Google or a text code.") {
        SoftButton(if (open) "Cancel" else if (has) "Change password" else "Add a password", Modifier.fillMaxWidth()) { open = !open }
        AnimatedVisibility(open) {
            Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (has) Input(cur, { cur = it }, "Current password", secret = true)
                Input(next, { next = it }, "New password", secret = true)
                Text("10 or more characters, with upper and lower case letters and a digit.", style = MaterialTheme.typography.bodySmall, color = if (next.isEmpty() || Security.strong(next)) Pal.muted else Pal.down)
                GradientButton("Save password", Modifier.fillMaxWidth(), enabled = Security.strong(next) && (!has || cur.isNotEmpty()), busy = act.busy) {
                    act.run { Api.post("/auth/password", JSONObject().put("current", cur).put("next", next)); cur = ""; next = ""; open = false; onDone(); "Password saved" }
                }
            }
        }
        ActionResult(act, Modifier.padding(top = 8.dp))
    }
}

@Composable
internal fun TwoFactorCard(on: Boolean, hasPassword: Boolean, onDone: suspend () -> Unit) {
    val ctx = LocalContext.current
    var setup by remember { mutableStateOf<JSONObject?>(null) }
    var code by remember { mutableStateOf("") }
    var pw by remember { mutableStateOf("") }
    var recovery by remember { mutableStateOf<List<String>?>(null) }
    val act = rememberAction()
    Section("Two-factor sign-in", "A 6-digit code from an authenticator app each time you sign in.") {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Status", style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.weight(1f))
            Tag(if (on) "On" else "Off", if (on) Pal.up else Pal.muted)
        }
        Spacer(Modifier.height(10.dp))
        val s = setup
        when {
            on -> {
                if (hasPassword) Input(pw, { pw = it }, "Password to turn it off", secret = true)
                Spacer(Modifier.height(8.dp))
                SoftButton("Turn off two-factor", Modifier.fillMaxWidth(), tint = Pal.down, enabled = !act.busy && (!hasPassword || pw.isNotEmpty())) {
                    act.run { Api.post("/auth/totp/disable", JSONObject().put("password", pw).put("confirm", pw)); pw = ""; onDone(); "Two-factor sign-in is off" }
                }
            }
            s == null -> SoftButton("Set up two-factor", Modifier.fillMaxWidth(), enabled = !act.busy) { act.run { setup = Api.post("/auth/totp/setup"); null } }
            else -> Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Add Brightolio to your authenticator app, then type the code it shows.", style = MaterialTheme.typography.bodyMedium)
                SoftButton("Open authenticator app", Modifier.fillMaxWidth(), icon = Icons.AutoMirrored.Outlined.OpenInNew) {
                    runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(s.optString("uri")))) }.onFailure { act.error = "No authenticator app found. Copy the key instead." }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    SelectionContainer(Modifier.weight(1f)) { Text(s.optString("secret"), fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.bodyMedium) }
                    SoftButton("Copy", icon = Icons.Outlined.ContentCopy) { copy(ctx, s.optString("secret")) }
                }
                Input(code, { code = it.filter(Char::isDigit).take(6) }, "6-digit code", number = true)
                GradientButton("Turn on two-factor", Modifier.fillMaxWidth(), enabled = code.length == 6, busy = act.busy) {
                    act.run {
                        val r = Api.post("/auth/totp/enable", JSONObject().put("code", code))
                        recovery = r.optJSONArray("recoveryCodes")?.let { a -> (0 until a.length()).map { a.optString(it) } }
                        setup = null; code = ""; onDone(); "Two-factor sign-in is on"
                    }
                }
            }
        }
        ActionResult(act, Modifier.padding(top = 8.dp))
    }
    recovery?.takeIf { it.isNotEmpty() }?.let { codes ->
        AlertDialog(
            onDismissRequest = {},
            title = { Text("Save your recovery codes") },
            text = {
                Column {
                    Text("Each code works once if you lose your phone. They are shown only now.", style = MaterialTheme.typography.bodyMedium)
                    Spacer(Modifier.height(10.dp))
                    SelectionContainer { Text(codes.joinToString("\n"), fontFamily = FontFamily.Monospace) }
                }
            },
            confirmButton = { TextButton(onClick = { recovery = null }) { Text("I saved them") } },
            dismissButton = { TextButton(onClick = { copy(ctx, codes.joinToString("\n")) }) { Text("Copy") } },
        )
    }
}

@Composable
private fun DeleteDialog(u: JSONObject, onClose: () -> Unit) {
    val app = LocalApp.current
    val hasPw = u.optBoolean("hasPassword")
    var v by remember { mutableStateOf("") }
    val act = rememberAction()
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text("Delete your account?") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("This cannot be undone. Your strategies, alerts, watchlists and history are deleted. Connected brokers keep your money and positions.", style = MaterialTheme.typography.bodyMedium)
                if (hasPw) Input(v, { v = it }, "Your password", secret = true)
                act.error?.let { Text(it, color = Pal.down, style = MaterialTheme.typography.bodySmall) }
            }
        },
        confirmButton = {
            TextButton(enabled = !act.busy && (!hasPw || v.isNotEmpty()), onClick = {
                act.run { Api.post("/auth/delete", JSONObject().put("password", v).put("confirm", v)); app.onSignOut(); null }
            }) { Text("Delete forever", color = Pal.down) }
        },
        dismissButton = { TextButton(onClick = onClose) { Text("Cancel") } },
    )
}

private fun copy(ctx: Context, s: String) {
    (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("Brightolio", s))
}
