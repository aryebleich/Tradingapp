package com.brightolio.app

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject

/**
 * The beta notice (MOBILE-36, the website's BETA-01). The server sends it as `beta: {label, text}` (GET
 * /api/auth/me in user.beta; before sign-in GET /api/public/features), or null when the one switch in
 * Admin → Sections is off. Every word comes from the server, so the switch removes it here too. Closing the
 * message is remembered on this phone for that text; a new text shows again. The tag next to the logo stays
 * while the notice is on.
 */
object Beta {
    data class Notice(val label: String, val text: String)

    fun parse(o: JSONObject?): Notice? = o?.optJSONObject("beta")?.let { b ->
        val text = b.optString("text").trim()
        if (text.isEmpty()) null else Notice(b.optString("label").trim().ifEmpty { "Beta" }, text)
    }

    /** What is remembered when the member closes the message: the text, so a changed notice shows again. */
    fun key(n: Notice) = Integer.toHexString(n.text.hashCode())
    fun closed(n: Notice, saved: String?) = saved == key(n)
}

/** The small tag with the label (for example "Beta") next to the logo or the name. */
@Composable
fun BetaTag(n: Beta.Notice?, modifier: Modifier = Modifier) {
    if (n != null) Tag(n.label, Pal.live, modifier)
}

/** The message the member can close; nothing when the notice is off or was closed on this phone. */
@Composable
fun BetaMessage(n: Beta.Notice?, prefs: Prefs, modifier: Modifier = Modifier) {
    var saved by remember { mutableStateOf(prefs.betaClosed) }
    AnimatedVisibility(n != null && !Beta.closed(n, saved), modifier) {
        val notice = n ?: return@AnimatedVisibility
        Glass(Modifier.fillMaxWidth(), padding = 14.dp) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(notice.text, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.weight(1f).padding(end = 6.dp))
                IconButton(onClick = { prefs.betaClosed = Beta.key(notice); saved = prefs.betaClosed }) { Icon(Icons.Outlined.Close, "Close the beta notice", tint = Pal.faint) }
            }
        }
    }
}
