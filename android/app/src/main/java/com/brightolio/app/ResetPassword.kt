package com.brightolio.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import org.json.JSONObject

/**
 * EMAIL-01 in the app: the emailed password-reset link (".../app#/reset?token=...", sent through the website's email
 * service) opens this screen on the phone, signed in or not, and the new password is set here (POST /api/auth/reset),
 * as on the website. The token is kept only in memory, never saved.
 */
object Reset {
    /** A reset link waiting to be shown (set by MainActivity from an App Link). */
    val pending = mutableStateOf<String?>(null)

    /** The token of a reset link on this app's own site, or null. */
    fun token(url: String, base: String): String? {
        val host = runCatching { java.net.URI(base).host }.getOrNull() ?: return null
        val u = runCatching { java.net.URI(url) }.getOrNull() ?: return null
        if (u.scheme != "https" || u.host != host || u.path?.trimEnd('/') != "/app") return null
        val f = u.rawFragment ?: return null
        if (!f.startsWith("/reset?")) return null
        return f.substringAfter('?').split('&').firstOrNull { it.startsWith("token=") }?.substringAfter("token=")
            ?.let { java.net.URLDecoder.decode(it, "UTF-8") }?.takeIf { Regex("^[A-Za-z0-9_\\-]{16,200}$").matches(it) }
    }

    fun strong(p: String) = p.length >= 10 && p.any { it.isLowerCase() } && p.any { it.isUpperCase() } && p.any { it.isDigit() }

    /** What the forgot-password answer means for the person waiting for the email. */
    fun sentNote(email: String, answer: JSONObject?): String =
        if (answer?.optBoolean("unavailable") == true) "Password emails are not working right now. Try again later, or ask support from the website's Help page."
        else "If an account uses $email, a reset link is on its way. Tap it on this phone: it opens here, where you choose a new password."
}

@Composable
fun ResetPasswordScreen(token: String, onDone: () -> Unit, onCancel: () -> Unit) {
    var password by remember { mutableStateOf("") }
    var again by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val can = Reset.strong(password) && password == again && !busy
    BackHandler(onBack = onCancel)
    Backdrop {
        Column(
            Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = androidx.compose.foundation.layout.Arrangement.Center,
        ) {
            Column(Modifier.widthIn(max = 420.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Brand()
                Spacer(Modifier.height(20.dp))
                Text("Choose a new password", style = MaterialTheme.typography.headlineMedium)
                Spacer(Modifier.height(6.dp))
                Text("From the reset link in your email. Every device signed in to your account is signed out.", color = Pal.muted, textAlign = TextAlign.Center)
                Spacer(Modifier.height(24.dp))
                for ((label, value, set) in listOf(Triple("New password", password) { v: String -> password = v }, Triple("New password again", again) { v: String -> again = v })) {
                    OutlinedTextField(
                        value, set, label = { Text(label) }, singleLine = true, shape = RoundedCornerShape(16.dp), colors = fieldColors(),
                        visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    )
                }
                Text(
                    if (again.isNotEmpty() && again != password) "The two passwords are not the same." else "At least 10 characters, with upper and lower case letters and a number.",
                    style = MaterialTheme.typography.bodySmall, color = if ((password.isEmpty() || Reset.strong(password)) && (again.isEmpty() || again == password)) Pal.muted else Pal.down,
                    modifier = Modifier.fillMaxWidth().padding(start = 4.dp),
                )
                Spacer(Modifier.height(16.dp))
                GradientButton(if (busy) "Saving…" else "Save new password", enabled = can, busy = busy) {
                    busy = true; err = null
                    scope.launch {
                        try { withTimeout(30_000) { Api.post("/auth/reset", JSONObject().put("token", token).put("password", password)) }; onDone() }
                        catch (e: ApiException) { err = e.message }
                        catch (e: TimeoutCancellationException) { err = "Brightolio is taking too long to answer. Try again." }
                        finally { busy = false }
                    }
                }
                Banner(err, Pal.down)
                BackLink("Cancel") { onCancel() }
            }
        }
    }
}
