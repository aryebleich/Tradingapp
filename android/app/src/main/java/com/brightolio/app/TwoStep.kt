package com.brightolio.app

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import org.json.JSONObject

/**
 * SEC-30 in the app: when the owner makes two-factor sign-in required (Admin → Security), /auth/me says so for each
 * member ({ mfa: { required, done, deadline, grace, mustSetUp } }). During the grace days Home shows a notice; after
 * the deadline the app shows only the set-up screen until an authenticator app is set up, as the website's Security
 * page, because the server then refuses everything else.
 */
object TwoStep {
    fun of(u: JSONObject?): JSONObject? = u?.optJSONObject("mfa")?.takeIf { it.optBoolean("required") && !it.optBoolean("done") }
    fun mustSetUp(u: JSONObject?) = of(u)?.optBoolean("mustSetUp") == true
    /** The Home notice during the grace days, or null. */
    fun notice(u: JSONObject?): String? {
        val m = of(u) ?: return null
        if (m.optBoolean("mustSetUp")) return null
        val by = m.optLong("deadline").takeIf { it > 0 }?.let { " by " + Admin.date(it) } ?: ""
        return "Your account needs two-factor sign-in$by. Set up an authenticator app in Account & security: it takes a minute."
    }
}

@Composable
internal fun MfaSetupScreen(u: JSONObject, onDone: () -> Unit, onCancel: () -> Unit) {
    Backdrop {
        Column(
            Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(Modifier.widthIn(max = 460.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Brand(size = 64)
                Spacer(Modifier.height(16.dp))
                Text("Set up two-factor sign-in to continue", style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
                Spacer(Modifier.height(6.dp))
                Text("Your account now needs a second step at sign-in. Set up an authenticator app below; then everything opens again.",
                    color = Pal.muted, textAlign = TextAlign.Center)
                Spacer(Modifier.height(18.dp))
                // The recovery codes are shown once, in a window over this screen: the app moves on only when the member taps Continue.
                var finished by remember { mutableStateOf(false) }
                TwoFactorCard(u.optBoolean("totpEnabled") || finished, u.optBoolean("hasPassword")) { finished = true }
                if (finished) GradientButton("Continue", Modifier.fillMaxWidth().padding(top = 12.dp)) { onDone() }
                Spacer(Modifier.height(8.dp))
                Text("A passkey counts too: add one on the website's Security page.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, textAlign = TextAlign.Center)
                Text("Sign out", color = Pal.muted, style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 8.dp).clip(RoundedCornerShape(10.dp)).pressable(onClick = onCancel).padding(12.dp))
            }
        }
    }
}
