package com.brightolio.app

import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject

/**
 * TREND-05, 06 and 07 in the app: panels from a sentence (the website's public/panels.js, /api/scanners/panels).
 * "Stocks up over 3% on twice their usual volume" becomes a list that stays in the app and always shows its exact
 * rule. A panel can send a notice when a stock enters it, and can look back over the last year. A panel lists
 * stocks: it is not a recommendation and never places or prepares an order.
 */
object Panels {
    data class Row(val symbol: String, val at: Map<String, Double?>)
    data class Result(val cols: List<String>, val matches: Int, val rows: List<Row>, val noData: Int, val looked: Int, val at: Long, val late: Boolean, val source: String?, val instead: String?, val risk: String?)
    data class Panel(val id: String, val name: String, val text: String, val spec: JSONObject, val alert: Boolean, val list: String, val rule: List<String>, val sort: String, val how: List<Pair<String, String>>)
    data class Spread(val low: Double, val high: Double, val mid: Double, val avg: Double, val up: Int, val worst: Double, val best: Double)
    data class Ahead(val h: Int, val rule: Spread?, val every: Spread?)
    data class Look(val met: Int, val onDays: Int, val days: Int, val from: String?, val to: String?, val few: Boolean, val ahead: List<Ahead>, val per: List<Triple<String, String, String?>>, val limits: List<String>, val sample: Boolean, val instead: String?, val risk: String?, val noData: Int)

    val EXAMPLES = listOf("Stocks up over 3% on twice their usual volume", "Nasdaq stocks within 2% of their 52-week high", "Dow stocks below their 200-day average with RSI under 35", "My watchlist down today")
    val HEAD = mapOf("price" to "Price", "change" to "Today", "change1w" to "Week", "change1m" to "Month", "change3m" to "3 months", "relVol" to "Volume", "dollars" to "Traded a day",
        "offHigh" to "From high", "sma20" to "20-day", "sma50" to "50-day", "sma200" to "200-day", "rsi" to "RSI")
    val SOURCES = mapOf("alpaca" to "Alpaca", "yahoo" to "Yahoo", "stooq" to "Stooq", "synthetic" to "sample prices, not real")
    const val SMALL_PRINT = "A panel lists stocks that meet a rule. It is not a recommendation and never places an order. Alerts come in the app and as a push notification, checked every 5 minutes while the US market is open, and name a stock once a day for each panel."

    private fun strings(a: JSONArray?) = a?.let { x -> (0 until x.length()).map { x.optString(it) } }.orEmpty()
    private fun text(o: JSONObject, k: String) = o.optString(k).takeIf { it.isNotBlank() && it != "null" }

    fun panel(o: JSONObject) = Panel(o.optString("id"), o.optString("name"), o.optString("text"), o.optJSONObject("spec") ?: JSONObject(), o.optBoolean("alert"), o.optString("list"),
        strings(o.optJSONArray("rule")), o.optString("sort"), o.optJSONArray("how")?.objects().orEmpty().map { it.optString("name") to it.optString("calc") })
    fun panels(d: JSONObject) = d.optJSONArray("panels")?.objects().orEmpty().map(::panel)

    fun result(r: JSONObject): Result {
        val cols = strings(r.optJSONArray("cols"))
        val rows = r.optJSONArray("rows")?.objects().orEmpty().map { x -> val at = x.optJSONObject("at") ?: JSONObject(); Row(x.optString("symbol"), cols.associateWith { at.num(it) }) }
        return Result(cols, r.optInt("matches"), rows, r.optInt("noData"), r.optInt("looked"), r.optLong("at"), r.optBoolean("late"), text(r, "source"), text(r, "instead"), text(r, "risk"))
    }

    /** One figure as the website shows it. */
    fun cell(col: String, v: Double?): String = when {
        v == null -> "-"
        col == "price" -> Fmt.money(v)
        col == "dollars" -> if (v >= 1000) "$" + String.format(java.util.Locale.US, "%.1f", v / 1000) + "B" else "$" + Math.round(v) + "M"
        col == "relVol" -> String.format(java.util.Locale.US, "%.1f", v) + "×"
        col == "rsi" -> Math.round(v).toString()
        else -> (if (v > 0) "+" else "") + String.format(java.util.Locale.US, "%.2f", v) + "%"
    }

    fun footer(r: Result): String {
        val shown = if (r.matches > r.rows.size) ", the first ${r.rows.size} shown" else ""
        val nd = if (r.noData > 0) "; ${r.noData} without enough data" else ""
        val src = r.source?.let { " (" + (SOURCES[it] ?: it) + ", daily bars)" } ?: ""
        val time = if (r.at > 0) java.time.Instant.ofEpochMilli(r.at).atZone(java.time.ZoneId.systemDefault()).toLocalTime().format(java.time.format.DateTimeFormatter.ofPattern("h:mm a", java.util.Locale.US)) else "-"
        return "${r.matches} of ${r.looked} match$shown$nd. ${if (r.late) "Prices are not answering; these are" else "Prices"} from $time$src."
    }

    private fun spread(o: JSONObject?) = o?.let { Spread(it.num("low") ?: 0.0, it.num("high") ?: 0.0, it.num("mid") ?: 0.0, it.num("avg") ?: 0.0, it.optInt("up"), it.num("worst") ?: 0.0, it.num("best") ?: 0.0) }
    fun look(d: JSONObject) = Look(d.optInt("met"), d.optInt("onDays"), d.optInt("days"), text(d, "from"), text(d, "to"), d.optBoolean("few"),
        d.optJSONArray("ahead")?.objects().orEmpty().map { Ahead(it.optInt("h"), spread(it.optJSONObject("rule")), spread(it.optJSONObject("every"))) },
        d.optJSONArray("per")?.objects().orEmpty().map { Triple(it.optString("symbol"), "${it.optInt("met")} of ${it.optInt("of")}", text(it, "last")) },
        strings(d.optJSONArray("limits")), d.optString("source").contains("synthetic"), text(d, "instead"), text(d, "risk"), d.optInt("noData"))

    fun day(d: String?): String = d?.let { runCatching { java.time.LocalDate.parse(it).format(java.time.format.DateTimeFormatter.ofPattern("MMM d, yyyy", java.util.Locale.US)) }.getOrNull() } ?: "-"
    fun p1(v: Double) = (if (v > 0) "+" else "") + String.format(java.util.Locale.US, "%.1f", v) + "%"

    fun lookSummary(l: Look): String = when {
        l.met > 0 -> "Stocks on this list met the rule ${"%,d".format(l.met)} times on ${l.onDays} of ${l.days} trading days, from ${day(l.from)} to ${day(l.to)}."
        l.days > 0 -> "No stock on this list met the rule in ${l.days} trading days."
        else -> "There is not enough price history for this rule."
    }
    fun aheadLine(name: String, s: Spread?) = if (s == null) "$name: no results yet" else "$name: 8 in 10 between ${p1(s.low)} and ${p1(s.high)}, the middle one ${p1(s.mid)}; rose ${s.up}% of the time"
}

@Composable
fun PanelsScreen() {
    val app = LocalApp.current
    var n by remember { mutableStateOf(0) }
    val saved = rememberLoaded(n) { Panels.panels(Api.obj("/scanners/panels")) }
    var list by remember { mutableStateOf<List<Panels.Panel>?>(null) }
    val panels = list ?: saved.data
    var text by remember { mutableStateOf("") }
    var tried by remember { mutableStateOf<JSONObject?>(null) }
    val ask = rememberAction()
    val act = rememberAction()
    var removing by remember { mutableStateOf<Panels.Panel?>(null) }
    fun attempt(t: String) { text = t; ask.run { tried = Api.post("/scanners/panels/try", JSONObject().put("text", t.trim())); null } }
    Column(Modifier.fillMaxSize()) {
        BackHeader("My panels") { app.back() }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
            Section("Make a panel", "Describe a list in your own words and keep it here. Every panel shows its exact rule.", Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                Input(text, { text = it.take(300) }, "What do you want to see?", hint = Panels.EXAMPLES[0])
                GradientButton("Make the panel", Modifier.fillMaxWidth().padding(top = 8.dp), enabled = text.isNotBlank() && !ask.busy) { attempt(text) }
                Row(Modifier.horizontalScroll(rememberScrollState()).padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    for (x in Panels.EXAMPLES) Pill(x, false) { attempt(x) }
                }
                ActionResult(ask)
            }
            tried?.let { d ->
                val p = Panels.panel(d)
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
                    Text("Check the rule, then keep it", style = MaterialTheme.typography.titleMedium)
                    RuleLine(p)
                    val unused = d.optJSONObject("spec")?.optJSONArray("unused")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
                    if (unused.isNotEmpty()) Banner("Not used, because a panel can't check it: ${unused.joinToString(", ")}.", Pal.live)
                    if (d.optString("engine") == "AI") Text("AI read your sentence. Check that the rule above is what you meant.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                    Row(Modifier.padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SoftButton("Keep this panel", Modifier.weight(1f)) {
                            act.run {
                                val kept = Panels.panel(Api.post("/scanners/panels", JSONObject().put("text", d.optString("text")).put("spec", d.optJSONObject("spec"))))
                                list = (panels.orEmpty()) + kept; tried = null; text = ""; null
                            }
                        }
                        SoftButton("Discard", Modifier.weight(1f), tint = Pal.muted) { tried = null }
                    }
                    d.optJSONObject("result")?.let { ResultTable(Panels.result(it)) }
                    HowLines(p)
                }
            }
            ActionResult(act, Modifier.padding(horizontal = 20.dp))
            when {
                panels == null && saved.error == null -> Box(Modifier.padding(20.dp)) { SkeletonRows(3) }
                panels == null -> Box(Modifier.padding(20.dp)) { Problem(saved.error ?: "", saved::refresh) }
                panels.isEmpty() -> Text("No panels yet. Write a sentence above or tap an example.", color = Pal.muted, modifier = Modifier.padding(20.dp))
                else -> panels.forEachIndexed { i, p ->
                    PanelCard(p, i > 0, i < panels.size - 1,
                        onMove = { by -> act.run { list = Panels.panels(Api.call("PATCH", "/scanners/panels/${p.id}", JSONObject().put("move", by)) as? JSONObject ?: JSONObject()); null } },
                        onAlert = { on -> act.run { list = Panels.panels(Api.call("PATCH", "/scanners/panels/${p.id}", JSONObject().put("alert", on)) as? JSONObject ?: JSONObject()); if (on) "Alerts are on for \"${p.name}\"." else null } },
                        onRemove = { removing = p })
                }
            }
            Text(Panels.SMALL_PRINT, style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp))
            Spacer(Modifier.height(24.dp))
        }
    }
    removing?.let { p ->
        AlertDialog(onDismissRequest = { removing = null }, title = { Text("Remove \"${p.name}\"?") }, text = { Text("The panel and its alerts are removed.") },
            confirmButton = { TextButton({ removing = null; act.run { Api.call("DELETE", "/scanners/panels/${p.id}"); list = panels.orEmpty().filter { it.id != p.id }; null } }) { Text("Remove") } },
            dismissButton = { TextButton({ removing = null }) { Text("Keep") } })
    }
}

@Composable
private fun RuleLine(p: Panels.Panel) {
    Text((listOf(p.list) + p.rule).joinToString(" · "), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium, modifier = Modifier.padding(vertical = 4.dp))
}

@Composable
private fun HowLines(p: Panels.Panel) {
    var open by remember { mutableStateOf(false) }
    Text(if (open) "Hide how each figure is worked out" else "How each figure is worked out", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge,
        modifier = Modifier.padding(top = 6.dp).pressable(label = "How each figure is worked out") { open = !open }.padding(vertical = 6.dp))
    if (open) {
        for ((k, v) in p.how) Text("$k: $v", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(vertical = 2.dp))
        Text(p.sort, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
    }
}

@Composable
private fun ResultTable(r: Panels.Result) {
    val app = LocalApp.current
    r.instead?.let { Banner(it, Pal.live) }
    if (r.rows.isEmpty()) Text("Nothing meets this rule right now.", color = Pal.muted, modifier = Modifier.padding(vertical = 6.dp))
    else Column(Modifier.horizontalScroll(rememberScrollState()).padding(vertical = 4.dp)) {
        Row { Text("Symbol", Modifier.width(76.dp), style = MaterialTheme.typography.labelMedium, color = Pal.muted); for (c in r.cols) Text(Panels.HEAD[c] ?: c, Modifier.width(84.dp), style = MaterialTheme.typography.labelMedium, color = Pal.muted) }
        for (x in r.rows) Row(Modifier.pressable(label = x.symbol) { app.asset(x.symbol) }.padding(vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(x.symbol, Modifier.width(76.dp), fontWeight = FontWeight.SemiBold)
            for (c in r.cols) { val v = x.at[c]; Text(Panels.cell(c, v), Modifier.width(84.dp), color = if (c == "price" || c == "relVol" || c == "rsi" || c == "dollars" || v == null || v == 0.0) MaterialTheme.colorScheme.onSurface else if (v > 0) Pal.up else Pal.down) }
        }
    }
    Text(Panels.footer(r), style = MaterialTheme.typography.bodySmall, color = Pal.muted)
    r.risk?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Pal.down, modifier = Modifier.padding(top = 4.dp)) }
}

@Composable
private fun PanelCard(p: Panels.Panel, canUp: Boolean, canDown: Boolean, onMove: (Int) -> Unit, onAlert: (Boolean) -> Unit, onRemove: () -> Unit) {
    val res = rememberLoaded(p.id, everyMs = 90_000) { Panels.result(Api.obj("/scanners/panels/${p.id}/list").optJSONObject("result") ?: JSONObject()) }
    var back by remember { mutableStateOf(false) }
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
        Text(p.name, style = MaterialTheme.typography.titleMedium)
        RuleLine(p)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Alert me when a stock enters", style = MaterialTheme.typography.bodyMedium)
                Text("In the app and as a push notification", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
            }
            Switch(p.alert, onCheckedChange = onAlert)
        }
        val r = res.data
        when {
            r != null -> ResultTable(r)
            res.error != null -> Problem(res.error ?: "", res::refresh)
            else -> SkeletonRows(2)
        }
        if (back) LookBack(p.id)
        SoftButton(if (back) "Hide the look back" else "Look back a year", Modifier.fillMaxWidth().padding(top = 8.dp)) { back = !back }
        Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            SoftButton("Move up", Modifier.weight(1f), enabled = canUp, tint = Pal.muted) { onMove(-1) }
            SoftButton("Move down", Modifier.weight(1f), enabled = canDown, tint = Pal.muted) { onMove(1) }
            SoftButton("Remove", Modifier.weight(1f), tint = Pal.down) { onRemove() }
        }
    }
}

@Composable
private fun LookBack(id: String) {
    val app = LocalApp.current
    val d = rememberLoaded(id) { Panels.look(Api.obj("/scanners/panels/$id/lookback")) }
    val l = d.data
    Column(Modifier.padding(vertical = 8.dp)) {
        Text("The last year of this rule", style = MaterialTheme.typography.titleSmall)
        when {
            l == null && d.error == null -> SkeletonRows(2)
            l == null -> Problem(d.error ?: "", d::refresh)
            else -> {
                l.instead?.let { Banner(it, Pal.live) }
                if (l.sample) Banner("These are sample prices, not real ones.", Pal.live)
                Text(Panels.lookSummary(l), style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 4.dp))
                if (l.met > 0 && l.few) Banner("It was met on only ${l.onDays} different days. That is too few to learn much from.", Pal.live)
                if (l.met > 0) {
                    for (a in l.ahead) {
                        Text("The next ${if (a.h == 1) "trading day" else "${a.h} trading days"}", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 6.dp))
                        Text(Panels.aheadLine("After the rule", a.rule), style = MaterialTheme.typography.bodySmall)
                        Text(Panels.aheadLine("All days", a.every), style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                    }
                    Text("Each stock", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(top = 8.dp))
                    for ((s, met, last) in l.per.take(15)) Row(Modifier.fillMaxWidth().pressable(label = s) { app.asset(s) }.padding(vertical = 4.dp)) {
                        Text(s, Modifier.weight(1f), fontWeight = FontWeight.SemiBold); Text("$met days", Modifier.weight(1f)); Text(Panels.day(last), color = Pal.muted)
                    }
                }
                for (x in l.limits) Text("• $x", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 3.dp))
                if (l.noData > 0) Text("${l.noData} without enough data left out.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                l.risk?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Pal.down, modifier = Modifier.padding(top = 4.dp)) }
            }
        }
    }
}
