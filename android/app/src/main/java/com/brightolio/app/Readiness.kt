package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import org.json.JSONObject

/** One step of the paper-to-live checklist (GET /api/daycoach/ready, src/trading/readiness.js). */
data class ReadyItem(val key: String, val ok: Boolean, val name: String, val note: String, val href: String)
data class Ready(val items: List<ReadyItem>, val done: Int, val total: Int, val note: String)

object Readiness {
    fun parse(o: JSONObject?): Ready? = o?.let {
        val items = it.optJSONArray("items")?.objects()?.map { i -> ReadyItem(i.optString("key"), i.optBoolean("ok"), i.optString("name"), i.optString("note"), i.optString("href")) }.orEmpty()
        if (items.isEmpty()) null else Ready(items, it.optInt("done", items.count { i -> i.ok }), it.optInt("total", items.size), it.optString("note"))
    }

    /** The website link of a step, inside the app (the native screen when the app has one). */
    fun path(href: String) = if (href.startsWith("#/")) "/app$href" else href
}

/**
 * The checklist. With [onOpen], steps not done yet open where they are done; inside an order review it is
 * passed as null, so a tap can't leave an order half made. It informs only and never blocks anything.
 */
@Composable
fun ReadyList(r: Ready, onOpen: ((String) -> Unit)?) {
    Text("${r.done} of ${r.total} done", style = MaterialTheme.typography.titleSmall)
    LinearProgressIndicator(progress = { if (r.total > 0) r.done.toFloat() / r.total else 0f }, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp))
    for (i in r.items) {
        val open = if (!i.ok && onOpen != null) ({ onOpen(Readiness.path(i.href)) }) else null
        Row(
            Modifier.fillMaxWidth().then(if (open != null) Modifier.pressable(scaleTo = 0.98f, onClick = open) else Modifier).padding(vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(28.dp).clip(CircleShape).background(if (i.ok) Pal.up else Pal.stroke), contentAlignment = Alignment.Center) {
                if (i.ok) Icon(Icons.Filled.Check, contentDescription = "Done", tint = Color.White, modifier = Modifier.size(18.dp))
            }
            Column(Modifier.weight(1f).padding(horizontal = 14.dp)) {
                Text(i.name, style = MaterialTheme.typography.titleSmall)
                Text(i.note, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
            }
            if (open != null) Text("Open", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge)
        }
    }
    Text(r.note, style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 6.dp))
}

/** "Before real money" on the day trading hub. */
@Composable
fun ReadyCard(modifier: Modifier = Modifier) {
    val open = web()
    val d = rememberLoaded("ready", LocalApp.current.version) { Readiness.parse(Api.obj("/daycoach/ready")) }
    val r = d.data ?: return
    Section("Before real money", "Habits that tend to come before trading real money. Practice stays free.", modifier) { ReadyList(r, open) }
}

/** The checklist inside the order review, on the first order on a real-money account. */
@Composable
fun FirstLiveNote(r: Ready) {
    Column(Modifier.fillMaxWidth().padding(top = 12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(4.dp, 18.dp).background(Pal.live))
            Text("  Your first real-money order here: a checklist", style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold)
        }
        ReadyList(r, null)
    }
}
