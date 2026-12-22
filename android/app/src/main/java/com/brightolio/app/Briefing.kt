package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject

/** The "Today" briefing on Home: the market session, orders waiting for approval and where the holdings stand. Facts only, no forecast. */
object Briefing {
    data class Line(val key: String, val title: String, val body: String, val tone: String)

    fun minutes(m: Int) = if (m >= 60) "${m / 60} h ${m % 60} min" else "$m min"

    fun lines(desk: JSONObject?, pending: JSONArray?, hide: Boolean): List<Line> {
        val out = mutableListOf<Line>()
        desk?.optJSONObject("session")?.let { s ->
            val st = s.optString("state")
            val body = when {
                s.has("minutesToClose") -> "Closes in ${minutes(s.optInt("minutesToClose"))}"
                s.has("minutesToOpen") -> "Opens in ${minutes(s.optInt("minutesToOpen"))}"
                st == "after" -> "Limit orders only until 8 PM New York time"
                else -> "Orders wait for the next session"
            }
            out += Line("market", s.optString("label").ifBlank { "Market" }, body, if (st == "open") "good" else "info")
        }
        val n = pending?.length() ?: 0
        if (n > 0) out += Line("approve", "$n strateg${if (n == 1) "y is" else "ies are"} waiting for you", "Approve or skip today's orders", "warn")
        val pos = desk?.optJSONArray("positions")?.objects().orEmpty().filter { !it.isNull("pnlPct") }
        if (pos.isNotEmpty()) {
            val best = pos.maxBy { it.optDouble("pnlPct") }
            val worst = pos.minBy { it.optDouble("pnlPct") }
            val body = if (hide) "Amounts hidden" else if (best === worst) "${best.optString("symbol")} ${Fmt.pct(best.optDouble("pnlPct"))} since you bought" else
                "${best.optString("symbol")} ${Fmt.pct(best.optDouble("pnlPct"))} · ${worst.optString("symbol")} ${Fmt.pct(worst.optDouble("pnlPct"))} since you bought"
            out += Line("holdings", "Best and weakest holding", body, "info")
        }
        return out
    }
}

@Composable
fun BriefingCard(onOpen: (String) -> Unit) {
    val app = LocalApp.current
    val desk = rememberLoaded("brief", app.account, app.version, everyMs = 60_000) { runCatching { Api.obj("/active?account=${app.account}") }.getOrNull() }.data
    val pending = rememberLoaded("briefp", app.version, everyMs = 120_000) { runCatching { Api.arr("/library/pending") }.getOrNull() }.data
    val lines = Briefing.lines(desk, pending, app.hide)
    if (lines.isEmpty()) return
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth(), padding = 8.dp) {
        Text("Today", style = MaterialTheme.typography.labelLarge, color = Pal.muted, modifier = Modifier.padding(start = 12.dp, top = 8.dp, bottom = 4.dp))
        for (l in lines) Row(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).pressable(scaleTo = 0.98f, label = l.title) { onOpen(l.key) }.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            val c = when (l.tone) { "good" -> Pal.up; "warn" -> Color(0xFFF59E0B); else -> MaterialTheme.colorScheme.primary }
            Box(Modifier.size(10.dp).clip(CircleShape).background(c))
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(l.title, style = MaterialTheme.typography.titleSmall)
                Text(l.body, style = MaterialTheme.typography.bodySmall.merge(Num), color = Pal.muted)
            }
        }
    }
}
