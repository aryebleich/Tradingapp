@file:OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class, androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import org.json.JSONObject

/** The plain words for the tilt levels (GET /api/daycoach, src/trading/daycoach.js). */
object DayCoach {
    fun level(l: String) = when (l) { "hot" -> "Tilt risk high"; "warm" -> "Warming up"; else -> "Calm" }

    /** The plan as the server takes it (PUT /api/daycoach/plan). */
    fun planBody(maxTrades: String, maxLosers: String, stopAt: String, setups: String, rule: String, hold: Boolean): JSONObject = JSONObject()
        .put("maxTrades", maxTrades.toIntOrNull() ?: 0).put("maxLosers", maxLosers.toIntOrNull() ?: 0)
        .put("stopAt", stopAt.trim()).put("setups", setups.trim()).put("rule", rule.trim()).put("hold", hold)

    /** "09:45" or "" (no stop time). */
    fun validTime(s: String) = s.isBlank() || Regex("^([01]\\d|2[0-3]):[0-5]\\d$").matches(s.trim())

    val PAINS = listOf(
        "Revenge trading after a loss" to "The tilt meter watches for quick re-entries and bigger size after a loss.",
        "Overtrading" to "Set a most-trades number and turn on \"Hold me to this plan\": buys stop at your limit. Selling always works.",
        "A bad day turns into a disaster" to "Stop after a number of losing trades, and set a daily loss limit in risk controls.",
        "Trading without a plan" to "Write the setups you trade today and your one rule before the open.",
        "Learning alone" to "Review the day: how well you kept the plan, and one lesson for tomorrow.",
    )
}

/**
 * The day trading hub: the tilt meter, the day trades on each real account, today's plan (optionally
 * enforced on buys), the end-of-day review and achievements for good habits. About process, never a prediction.
 */

@Composable
fun DayTradingScreen() {
    val app = LocalApp.current
    val d = rememberLoaded("dc", app.version) { Api.obj("/daycoach") }
    PullToRefreshBox(isRefreshing = d.busy && d.data != null, onRefresh = d::refresh, modifier = Modifier.fillMaxSize()) {
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { BackHeader("Day trading hub") { app.back() } }
            val x = d.data
            when {
                x == null && d.error == null -> item { Column(Modifier.padding(20.dp)) { SkeletonRows(5) } }
                x == null -> item { Column(Modifier.padding(20.dp)) { Problem(d.error ?: "", d::refresh) } }
                else -> {
                    item { Tilt(x.optJSONObject("tilt") ?: JSONObject()) }
                    item { DayTrades(x) }
                    item { Plan(x) { d.refresh() } }
                    item { Review(x.optJSONObject("review")) { d.refresh() } }
                    item { Badges(x.optJSONObject("badges") ?: JSONObject()) }
                    item { ReadyCard(Modifier.padding(horizontal = 20.dp)) }
                    item {
                        Section("What helps", "The problems day traders report most, and what this hub does about each.", Modifier.padding(horizontal = 20.dp)) {
                            for ((t, fix) in DayCoach.PAINS) {
                                Text(t, style = MaterialTheme.typography.titleSmall)
                                Text(fix, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(bottom = 10.dp))
                            }
                        }
                    }
                    item {
                        Text("Day trading is risky and most people who try it lose money. Practice on paper first. Not investment advice.",
                            style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(20.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun Tilt(t: JSONObject) {
    val level = t.optString("level", "calm")
    val score = t.optInt("score").coerceIn(0, 100)
    val tone = when (level) { "hot" -> Pal.down; "warm" -> Pal.warn; else -> Pal.up }
    Section("Tilt meter", modifier = Modifier.padding(horizontal = 20.dp)) {
        Box(Modifier.fillMaxWidth().height(12.dp).clip(RoundedCornerShape(6.dp)).background(Pal.cardHi)) {
            Box(Modifier.fillMaxWidth(score / 100f).height(12.dp).clip(RoundedCornerShape(6.dp)).background(tone))
        }
        Spacer(Modifier.height(10.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(DayCoach.level(level), style = MaterialTheme.typography.titleMedium, color = tone)
            Text("  $score of 100", style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
        }
        t.optString("advice").takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 6.dp)) }
        val signs = t.optJSONArray("signs")?.objects().orEmpty()
        if (signs.isEmpty()) Text("No warning signs today.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
        else for (s in signs) Text("• " + s.optString("text"), style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 4.dp))
        t.optJSONObject("today")?.let { td ->
            val pnl = td.num("pnl") ?: 0.0
            Text(
                "Today: ${td.optInt("trades")} buys, ${td.optInt("closed")} closed (${td.optInt("wins")} won, ${td.optInt("losses")} lost), ${Fmt.signed(pnl)} realized.",
                style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 8.dp),
            )
        }
    }
}

@Composable
private fun DayTrades(x: JSONObject) {
    val ended = x.optBoolean("pdtEnded")
    val list = x.optJSONArray("pdt")?.objects().orEmpty()
    Section(if (ended) "Day trades" else "Day trades left", modifier = Modifier.padding(horizontal = 20.dp)) {
        if (list.isEmpty()) Text("No real-account trades yet. The paper account has no day-trade limit.", style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
        for (a in list) Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(a.optString("account"), style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
            Text(
                when {
                    ended -> "${a.optInt("used")} in 5 trading days"
                    a.optBoolean("exempt") -> "No limit"
                    else -> "${a.optInt("left")} of ${a.optInt("max")} left"
                },
                style = MaterialTheme.typography.bodyMedium, color = if (!ended && !a.optBoolean("exempt") && a.optInt("left") == 0) Pal.down else MaterialTheme.colorScheme.onSurface,
            )
        }
        x.optString("pdtText").takeIf { ended && it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp)) }
    }
}

@Composable
private fun Plan(x: JSONObject, onSaved: () -> Unit) {
    val p = x.optJSONObject("plan") ?: JSONObject()
    var maxTrades by remember(p) { mutableStateOf(p.optInt("maxTrades").takeIf { it > 0 }?.toString().orEmpty()) }
    var maxLosers by remember(p) { mutableStateOf(p.optInt("maxLosers").takeIf { it > 0 }?.toString().orEmpty()) }
    var stopAt by remember(p) { mutableStateOf(p.optString("stopAt").takeIf { it != "null" }.orEmpty()) }
    var setups by remember(p) { mutableStateOf(p.optString("setups").takeIf { it != "null" }.orEmpty()) }
    var rule by remember(p) { mutableStateOf(p.optString("rule").takeIf { it != "null" }.orEmpty()) }
    var hold by remember(p) { mutableStateOf(p.optBoolean("hold")) }
    val act = rememberAction()
    Section("Today's plan", "Write it before the open. Blank or 0 means no limit.", Modifier.padding(horizontal = 20.dp)) {
        x.optString("block").takeIf { it.isNotBlank() && it != "null" }?.let { Banner(it, Pal.warn, Modifier.padding(bottom = 10.dp)) }
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Input(maxTrades, { maxTrades = it.filter(Char::isDigit).take(3) }, "Most trades", Modifier.weight(1f), number = true)
                Input(maxLosers, { maxLosers = it.filter(Char::isDigit).take(2) }, "Stop after losers", Modifier.weight(1f), number = true)
            }
            Input(stopAt, { stopAt = it.take(5) }, "No new buys after (New York, HH:MM)", hint = "15:30")
            Input(setups, { setups = it.take(200) }, "Setups I trade today", hint = "Opening range breakout")
            Input(rule, { rule = it.take(200) }, "My one rule", hint = "Every trade has a stop")
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Hold me to this plan", style = MaterialTheme.typography.bodyLarge)
                    Text("Block new buys at my limits. Selling always works.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                }
                Switch(hold, { hold = it })
            }
            GradientButton(if (x.optBoolean("planSaved")) "Update plan" else "Save plan", Modifier.fillMaxWidth(), enabled = DayCoach.validTime(stopAt), busy = act.busy) {
                act.run { Api.call("PUT", "/daycoach/plan", DayCoach.planBody(maxTrades, maxLosers, stopAt, setups, rule, hold)); onSaved(); "Plan saved" }
            }
            ActionResult(act)
        }
    }
}

@Composable
private fun Review(r: JSONObject?, onSaved: () -> Unit) {
    var score by remember(r) { mutableStateOf(r?.optInt("score") ?: 0) }
    var kept by remember(r) { mutableStateOf(r?.optBoolean("kept") ?: false) }
    var lesson by remember(r) { mutableStateOf(r?.optString("lesson")?.takeIf { it != "null" }.orEmpty()) }
    val act = rememberAction()
    Section("End-of-day review", "How well did you follow your plan today?", Modifier.padding(horizontal = 20.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for (n in 1..5) Pill(n.toString(), score == n, Modifier.weight(1f)) { score = n }
        }
        Spacer(Modifier.height(8.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Checkbox(kept, { kept = it })
            Text("I kept my plan today", style = MaterialTheme.typography.bodyMedium)
        }
        Input(lesson, { lesson = it.take(300) }, "One lesson for tomorrow", hint = "Waited for my setup")
        Spacer(Modifier.height(10.dp))
        GradientButton(if (r != null) "Update review" else "Save review", Modifier.fillMaxWidth(), enabled = score > 0, busy = act.busy) {
            act.run { Api.call("PUT", "/daycoach/review", JSONObject().put("score", score).put("kept", kept).put("lesson", lesson.trim())); onSaved(); "Saved. Nice work reviewing the day." }
        }
        ActionResult(act, Modifier.padding(top = 8.dp))
    }
}


@Composable
private fun Badges(b: JSONObject) {
    val list = b.optJSONArray("list")?.objects().orEmpty()
    val streak = b.optInt("streak")
    Section(
        "Achievements",
        (if (streak > 0) "$streak day${if (streak == 1) "" else "s"} in a row with a plan kept · " else "") + "${b.optInt("earned")} of ${list.size} earned. Earned for good habits, never for profit or trade count.",
        Modifier.padding(horizontal = 20.dp),
    ) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp), maxItemsInEachRow = 3) {
            for (x in list) {
                val on = x.optBoolean("earned")
                Column(
                    Modifier.weight(1f).clip(RoundedCornerShape(16.dp)).background(if (on) MaterialTheme.colorScheme.primary.copy(alpha = 0.14f) else Pal.cardHi).padding(10.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(x.optString("icon"), style = MaterialTheme.typography.titleLarge, color = if (on) Color.Unspecified else Pal.faint)
                    Text(x.optString("name"), style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, maxLines = 2)
                    Text(if (on) "Earned" else x.optString("how"), style = MaterialTheme.typography.labelSmall, color = Pal.muted, textAlign = TextAlign.Center, maxLines = 3)
                }
            }
        }
    }
}
