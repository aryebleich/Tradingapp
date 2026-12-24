package com.brightolio.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/**
 * AI morning picks (MOBILE-31), the website's #/newspicks: before the open the AI ranks the large US stocks
 * it expects to gain most today, with its reasons and sources, and its real record (losses included) is
 * shown first. Labelled information, not advice. In the app the picks run on the practice account only:
 * turning them on and approving a day go to the paper account (PUT /api/newspicks/settings, POST
 * /api/newspicks/approve, both checked on the server); real money stays behind its plan, password and
 * Admin switches.
 */
object Picks {
    data class Source(val title: String, val url: String)
    data class Pick(val rank: Int, val symbol: String, val score: Double?, val ret: Double?, val reasons: List<String>, val sources: List<Source>)
    data class Record(val days: Int, val picks: Int, val hitRate: Double?, val losses: Int, val avg: Double?, val worst: Double?, val best: Double?, val note: String)
    data class Past(val day: String, val symbol: String, val rank: Int, val ret: Double?)
    data class Day(
        val day: String, val picks: List<Pick>, val record: Record, val history: List<Past>, val confidence: String, val notAdvice: String,
        val settings: JSONObject, val placedToday: Boolean, val dataEnabled: Boolean,
    ) {
        val enabled: Boolean get() = settings.optBoolean("enabled")
        val onPaper: Boolean get() = settings.optString("account", "paper") == "paper" && !settings.optBoolean("live")
        /** The approve button: picks are on, set to "I approve each day", on the practice account, and today's are not placed yet. */
        val canApprove: Boolean get() = enabled && settings.optString("mode", "approve") == "approve" && onPaper && !placedToday && picks.isNotEmpty()
    }

    private fun JSONObject.num(k: String): Double? = if (isNull(k) || !has(k)) null else optDouble(k).takeUnless { it.isNaN() }
    private fun list(a: JSONArray?) = if (a == null) emptyList() else (0 until a.length()).mapNotNull { a.optJSONObject(it) }

    fun parse(o: JSONObject): Day {
        val picks = list(o.optJSONArray("picks")).map { p ->
            val rs = p.optJSONArray("reasons") ?: JSONArray()
            Pick(p.optInt("rank"), p.optString("symbol"), p.num("score"), p.num("ret"), (0 until rs.length()).map { rs.optString(it) }.filter { it.isNotBlank() },
                list(p.optJSONArray("sources")).map { Source(it.optString("title").ifBlank { it.optString("url") }, it.optString("url")) })
        }
        val r = o.optJSONObject("record") ?: JSONObject()
        val rec = Record(r.optInt("days"), r.optInt("picks"), r.num("hitRate"), r.optInt("losses"), r.num("avg"), r.num("worst"), r.num("best"), r.optString("note"))
        val hist = list(o.optJSONArray("history")).map { Past(it.optString("day"), it.optString("symbol"), it.optInt("rank"), it.num("ret")) }
        val ev = o.optJSONObject("evidence") ?: JSONObject()
        return Day(o.optString("day"), picks, rec, hist, ev.optString("confidenceText"),
            ev.optString("notAdvice").ifBlank { "Information, not advice. Past results do not promise future returns." },
            o.optJSONObject("settings") ?: JSONObject(), o.optBoolean("placedToday"), o.optBoolean("dataEnabled"))
    }

    /** Turning picks on or off from the app: always the practice account, approve each day, real money off. */
    fun settings(prev: JSONObject, enabled: Boolean): JSONObject {
        val s = JSONObject(prev.toString())
        s.put("enabled", enabled).put("account", "paper").put("live", false)
        if (!s.has("mode")) s.put("mode", "approve")
        s.remove("password")
        return s
    }

    fun pct(v: Double?) = if (v == null) "-" else String.format(Locale.US, "%+.2f%%", v)
}

@Composable
fun AiPicksScreen() {
    val app = LocalApp.current
    val open = web()
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val data = rememberLoaded(app.version) { Picks.parse(Api.obj("/newspicks")) }
    var note by remember { mutableStateOf<String?>(null) }
    var err by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        BackHeader("AI morning picks") { app.back() }
        PullToRefreshBox(isRefreshing = data.busy && data.data != null, onRefresh = data::refresh, modifier = Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize()) {
                item {
                    Text("Before the open, the AI reads the news and pre-market moves of large US stocks and ranks the ones it expects to gain most today.",
                        style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp))
                }
                val d = data.data
                when {
                    d == null && data.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(5) } }
                    d == null -> item { Box(Modifier.padding(20.dp)) { Problem(data.error ?: "", data::refresh) } }
                    else -> {
                        item { Banner(d.notAdvice, Pal.paper, Modifier.padding(horizontal = 20.dp, vertical = 4.dp)) }
                        item { RecordCard(d.record) }
                        item { SectionTitle("Today's picks · ${Income.day(d.day)}", Modifier.padding(horizontal = 20.dp).padding(top = 8.dp)) }
                        if (d.picks.isEmpty()) item {
                            Text(if (d.dataEnabled) "No picks yet today. They are made at 9:00 New York time on trading days." else "Picks need market data (news and pre-market prices), which is not set up yet.",
                                style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp))
                        }
                        items(d.picks, key = { "p" + it.symbol }) { p -> PickCard(p, onOpen = { app.asset(p.symbol) }, onSource = { openWeb(ctx, it) }) }
                        if (d.picks.isNotEmpty() && d.confidence.isNotBlank()) item {
                            Text(d.confidence, style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp))
                        }
                        item { Banner(note, Pal.up, Modifier.padding(horizontal = 20.dp, vertical = 4.dp)) }
                        item { Banner(err, Pal.down, Modifier.padding(horizontal = 20.dp, vertical = 4.dp)) }
                        if (d.canApprove) item {
                            GradientButton("Approve and place today's picks with practice money", Modifier.padding(horizontal = 20.dp, vertical = 8.dp), busy = busy) {
                                busy = true; err = null
                                scope.launch {
                                    try {
                                        val r = Api.post("/newspicks/approve")
                                        val res = r.optJSONArray("results") ?: JSONArray()
                                        val ok = (0 until res.length()).count { res.optJSONObject(it)?.optBoolean("ok") == true }
                                        note = "$ok of ${res.length()} placed on the practice account."; data.refresh()
                                    } catch (e: ApiException) { err = e.message } finally { busy = false }
                                }
                            }
                        } else if (d.placedToday) item {
                            Text("Today's picks are placed.", style = MaterialTheme.typography.bodyMedium, color = Pal.up, modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp))
                        }
                        item {
                            Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text("Use AI morning picks", style = MaterialTheme.typography.titleSmall)
                                        Text(if (d.onPaper) "On the practice account. You approve each day; nothing is placed without you." else "Set to a real account on the website. Turning it off here stops it.",
                                            style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                    }
                                    Switch(d.enabled, onCheckedChange = { on ->
                                        err = null
                                        scope.launch {
                                            try {
                                                val body = if (on || d.onPaper) Picks.settings(d.settings, on) else JSONObject(d.settings.toString()).put("enabled", false)
                                                Api.call("PUT", "/newspicks/settings", body); note = if (on) "AI morning picks are on, with practice money." else "AI morning picks are off."; data.refresh()
                                            } catch (e: ApiException) { err = e.message }
                                        }
                                    })
                                }
                                Text("Budget, picks a day and real money are set on the full page.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 8.dp))
                                SoftButton("More settings", Modifier.padding(top = 8.dp).fillMaxWidth(), tint = Pal.muted) { open("/app#/newspicks?web=1") }
                            }
                        }
                        if (d.history.isNotEmpty()) {
                            item { SectionTitle("Past picks", Modifier.padding(horizontal = 20.dp).padding(top = 8.dp)) }
                            items(d.history.take(20), key = { "h" + it.day + it.symbol }) { h ->
                                Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text(Income.day(h.day), style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.width(64.dp))
                                    Text("#${h.rank} ${h.symbol}", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                                    Text(Picks.pct(h.ret), style = MaterialTheme.typography.bodyMedium.merge(Num), color = when { h.ret == null -> Pal.muted; h.ret >= 0 -> Pal.up; else -> Pal.down })
                                }
                            }
                        }
                        item { Spacer(Modifier.height(24.dp)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun RecordCard(r: Picks.Record) {
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
        Text("The AI's real record", style = MaterialTheme.typography.titleSmall)
        if (r.days == 0) Text(r.note.ifBlank { "No completed days yet." } + " Every day's picks and their result, losses included, show here.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        else {
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Stat2("Hit rate", r.hitRate?.let { "${it.toInt()}%" } ?: "-", Modifier.weight(1f))
                Stat2("Losing picks", r.losses.toString(), Modifier.weight(1f))
                Stat2("Average pick", Picks.pct(r.avg), Modifier.weight(1f))
            }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Stat2("Worst day", Picks.pct(r.worst), Modifier.weight(1f))
                Stat2("Best day", Picks.pct(r.best), Modifier.weight(1f))
                Stat2("Days / picks", "${r.days} / ${r.picks}", Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun Stat2(k: String, v: String, modifier: Modifier) {
    Column(modifier) {
        Text(k, style = MaterialTheme.typography.labelMedium, color = Pal.faint)
        Text(v, style = MaterialTheme.typography.titleSmall.merge(Num), maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun PickCard(p: Picks.Pick, onOpen: () -> Unit, onSource: (String) -> Unit) {
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 5.dp).fillMaxWidth(), padding = 14.dp) {
        Row(Modifier.fillMaxWidth().pressable(scaleTo = 0.99f, label = p.symbol, onClick = onOpen), verticalAlignment = Alignment.CenterVertically) {
            Text("#${p.rank}", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary, modifier = Modifier.width(36.dp))
            TickerBadge(p.symbol, 40.dp)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(p.symbol, style = MaterialTheme.typography.titleSmall)
                p.score?.let { Text(String.format(Locale.US, "Score %.2f", it), style = MaterialTheme.typography.bodySmall, color = Pal.muted) }
            }
            p.ret?.let { Text(Picks.pct(it), style = MaterialTheme.typography.titleSmall.merge(Num), color = if (it >= 0) Pal.up else Pal.down) }
        }
        p.reasons.forEach { r -> Text("•  $r", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 6.dp)) }
        if (p.sources.isNotEmpty()) {
            Text("Sources", style = MaterialTheme.typography.labelMedium, color = Pal.faint, modifier = Modifier.padding(top = 8.dp))
            p.sources.take(3).forEach { s ->
                Text(s.title, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary, maxLines = 1, overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(vertical = 3.dp).pressable(scaleTo = 0.98f, label = s.title) { if (s.url.startsWith("https://")) onSource(s.url) })
            }
        }
    }
}
