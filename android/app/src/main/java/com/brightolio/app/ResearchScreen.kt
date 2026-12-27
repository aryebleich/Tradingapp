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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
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
 * Plain-language research (MOBILE-37 part 3; the website's #/research, public/pages/riskpages.js): look up a
 * company to read its latest 10-K or 10-Q in plain words (GET /api/plain-research/filing/:symbol; an AI summary that
 * costs credits, so it runs only when the member taps Summarize, with the cost shown first, as on the website) and its
 * news in short with every source (GET /api/plain-research/news/:symbol); and find stocks by numbers from SEC filings
 * (GET /api/plain-research/screen), by presets, sector, each number or plain words (POST /api/plain-research/ask).
 */
object Plain {
    data class Criterion(val id: String, val name: String, val unit: String, val scale: Double, val about: String)
    data class Row(val symbol: String, val name: String, val sector: String, val values: Map<String, Double?>)
    data class Screen(val unavailable: Boolean, val message: String?, val year: String, val rows: List<Row>, val criteria: List<Criterion>, val sectors: List<String>, val source: Pair<String, String>?)
    data class Filing(val company: String, val form: String, val filed: String, val period: String, val url: String, val plain: String?, val business: String?,
                      val numbers: List<String>, val risks: List<String>, val watch: List<String>, val note: String?, val excerpts: List<Pair<String, String>>)
    data class NewsItem(val n: Int, val headline: String, val source: String, val url: String, val at: String)
    data class News(val items: List<NewsItem>, val points: List<Pair<String, List<Int>>>, val message: String?)

    /** The website's presets, in display units ({ id: [min, max] }). */
    val PRESETS = listOf(
        "Cheap vs. profits" to mapOf("pe" to (0.0 to 15.0)),
        "Fast-growing sales" to mapOf("revenueGrowth" to (15.0 to null)),
        "Very profitable" to mapOf("netMargin" to (20.0 to null)),
        "The giants" to mapOf("marketCap" to (200.0 to null)),
    )

    private fun s(o: JSONObject, k: String) = o.optString(k).takeIf { it.isNotBlank() && it != "null" }
    private fun strings(a: JSONArray?) = (0 until (a?.length() ?: 0)).mapNotNull { a!!.optString(it).takeIf { s -> s.isNotBlank() } }

    fun screen(d: JSONObject): Screen {
        val crit = d.optJSONArray("criteria")?.objects().orEmpty().map { Criterion(it.optString("id"), it.optString("name"), it.optString("unit"), it.optDouble("scale", 1.0).takeIf { v -> v > 0 } ?: 1.0, it.optString("about")) }
        val rows = d.optJSONArray("rows")?.objects().orEmpty().map { r -> Row(r.optString("symbol"), s(r, "name") ?: "", r.optString("sector"), crit.associate { it.id to r.num(it.id) }) }
        val src = d.optJSONObject("source")?.let { it.optString("name") to it.optString("url") }
        return Screen(d.optBoolean("unavailable"), s(d, "message"), d.optString("year"), rows, crit, strings(d.optJSONArray("sectors")), src)
    }

    /** The rows that match every filter (display units, as the server's applyCriteria) and the sector. */
    fun apply(sc: Screen, filters: Map<String, Pair<Double?, Double?>>, sector: String?): List<Row> = sc.rows.filter { r ->
        if (sector != null && r.sector != sector) return@filter false
        sc.criteria.all { c ->
            val (lo, hi) = filters[c.id] ?: return@all true
            if (lo == null && hi == null) return@all true
            val v = r.values[c.id]?.div(c.scale) ?: return@all false
            (lo == null || v >= lo) && (hi == null || v <= hi)
        }
    }

    /** The filters from POST /api/plain-research/ask ({ filters: { id: [lo, hi] }, sector }). */
    fun asked(a: JSONObject): Pair<Map<String, Pair<Double?, Double?>>, String?> {
        val f = a.optJSONObject("filters") ?: JSONObject()
        val m = f.keys().asSequence().associateWith { k -> f.optJSONArray(k).let { x -> (if (x == null || x.isNull(0)) null else x.optDouble(0)) to (if (x == null || x.isNull(1)) null else x.optDouble(1)) } }
        return m to s(a, "sector")
    }

    fun filing(f: JSONObject): Filing {
        val sm = f.optJSONObject("summary")
        val ex = f.optJSONObject("excerpts") ?: JSONObject()
        val names = listOf("business" to "The business", "riskFactors" to "Risk factors", "mdna" to "Management's discussion")
        return Filing(f.optString("company"), f.optString("form"), f.optString("filed"), f.optString("period"), f.optString("url"),
            sm?.let { s(it, "plain") }, sm?.let { s(it, "business") }, strings(sm?.optJSONArray("numbers")), strings(sm?.optJSONArray("risks")), strings(sm?.optJSONArray("watch")),
            s(f, "note"), if (sm != null) emptyList() else names.mapNotNull { (k, t) -> s(ex, k)?.let { t to "$it…" } })
    }

    fun news(n: JSONObject): News {
        val items = n.optJSONArray("items")?.objects().orEmpty().map { NewsItem(it.optInt("n"), it.optString("headline"), it.optString("source"), it.optString("url"), it.optString("at")) }
        val pts = n.optJSONObject("summary")?.optJSONArray("points")?.objects().orEmpty().map { p -> p.optString("text") to p.optJSONArray("refs").let { r -> (0 until (r?.length() ?: 0)).map { r!!.optInt(it) } } }
        return News(items, pts, if (n.optBoolean("unavailable") || items.isEmpty()) s(n, "message") ?: "No recent news found." else null)
    }

    /** The credit cost line, as public/credit-cost.js words it; empty when free. */
    fun costText(n: Int, total: Double?): String = if (n <= 0) "" else "AI summary: costs $n credit${if (n == 1) "" else "s"}" + (total?.let { " · you have " + String.format(Locale.US, "%,d", it.toLong()) } ?: "")

    /** Only web links open (as the website's safeUrl). */
    fun safe(url: String) = url.startsWith("https://") || url.startsWith("http://")

    fun cap(v: Double?) = if (v == null) "-" else "$" + Math.round(v / 1e9) + "B"
    fun one(v: Double?, suffix: String = "") = if (v == null) "-" else String.format(Locale.US, "%.1f", v) + suffix
}

@Composable
fun ResearchScreen(start: String? = null) {
    val app = LocalApp.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    var input by rememberSaveable { mutableStateOf(start.orEmpty()) }
    var symbol by rememberSaveable { mutableStateOf(start?.uppercase()) }
    var form by rememberSaveable { mutableStateOf("10-K") }
    var filing by remember { mutableStateOf<Plain.Filing?>(null) }
    var filingErr by remember { mutableStateOf<String?>(null) }
    var reading by remember { mutableStateOf(false) }
    val news = rememberLoaded(symbol) { symbol?.let { Plain.news(Api.obj("/plain-research/news/" + java.net.URLEncoder.encode(it, "UTF-8"))) } }
    val credits = rememberLoaded("credits", app.version) { runCatching { Api.obj("/credits") }.getOrNull() }.data
    val cost = credits?.let { Plain.costText(it.optJSONObject("costs")?.optInt("filing") ?: 0, it.optJSONObject("balance")?.num("total")) }.orEmpty()
    val screen = rememberLoaded("screen", cache = "plain-screen") { Plain.screen(Api.obj("/plain-research/screen")) }
    val filters = remember { mutableStateMapOf<String, Pair<Double?, Double?>>() }
    var sector by rememberSaveable { mutableStateOf<String?>(null) }
    var ask by rememberSaveable { mutableStateOf("") }
    val asking = rememberAction()
    var understood by remember { mutableStateOf<JSONObject?>(null) }
    var showFilters by rememberSaveable { mutableStateOf(false) }
    fun look(s: String) { val v = s.trim().uppercase(); if (v.isNotEmpty()) { input = v; symbol = v; filing = null; filingErr = null; scope.launch { list.animateScrollToItem(0) } } }
    fun open(url: String) { if (Plain.safe(url)) openWeb(ctx, url) }

    Column(Modifier.fillMaxSize()) {
        BackHeader("Research & news") { app.back() }
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), state = list) {
            item {
                Text("Find stocks by numbers you can check, and read short summaries of a company's latest report and news. Every summary links to the original source with its date. Summaries can miss things; read the source before deciding.",
                    style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp))
            }
            item {
                Section("Look up a company", modifier = Modifier.padding(horizontal = 20.dp, vertical = 10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Input(input, { input = it.uppercase().take(12) }, "Symbol", Modifier.weight(1f), hint = "AAPL")
                        Spacer(Modifier.width(8.dp))
                        SoftButton("Look up") { look(input) }
                    }
                    Spacer(Modifier.height(8.dp))
                    Segmented(listOf("10-K", "10-Q"), form, { if (it == "10-K") "Yearly (10-K)" else "Quarterly (10-Q)" }) { form = it; filing = null }
                    val sym = symbol
                    if (sym != null) {
                        Spacer(Modifier.height(10.dp))
                        GradientButton(if (reading) "Reading the filing…" else "Summarize $sym's report", Modifier.fillMaxWidth(), enabled = !reading, busy = reading) {
                            reading = true; filingErr = null
                            scope.launch {
                                try { filing = Plain.filing(Api.obj("/plain-research/filing/" + java.net.URLEncoder.encode(sym, "UTF-8") + "?form=$form")); app.version++ }
                                catch (e: ApiException) { filingErr = e.message }
                                finally { reading = false }
                            }
                        }
                        if (cost.isNotEmpty()) Text(cost, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
                        Banner(filingErr, Pal.down)
                    }
                }
            }
            filing?.let { f ->
                item {
                    Section("${f.company}: ${f.form}", "Filed ${f.filed} · period ending ${f.period}", Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                        if (Plain.safe(f.url)) TextButton(onClick = { open(f.url) }) { Text("Read the original on SEC.gov ↗") }
                        if (f.plain != null) {
                            Text(f.plain, style = MaterialTheme.typography.bodyMedium)
                            f.business?.let { Bullets("The business", listOf(it), plain = true) }
                            Bullets("Key numbers (as stated)", f.numbers)
                            Bullets("Risks the company names", f.risks)
                            Bullets("What the company says to watch", f.watch)
                            Text("AI summary of the filing above. It can leave things out or get things wrong.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 8.dp))
                        } else {
                            f.note?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Pal.muted) }
                            for ((t, x) in f.excerpts) Bullets(t, listOf(x), plain = true)
                        }
                    }
                }
            }
            if (symbol != null) item {
                val n = news.data
                Section(if (n?.points?.isNotEmpty() == true) "News in short" else "News", modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) {
                    when {
                        n == null && news.error == null -> SkeletonRows(3)
                        n == null -> Problem(news.error ?: "", news::refresh)
                        n.message != null -> Text(n.message, style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
                        else -> {
                            for ((t, refs) in n.points) Text("•  $t ${refs.joinToString(" ") { "[$it]" }}", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 3.dp))
                            if (n.points.isNotEmpty()) Text("AI summary of the headlines below; the numbers point to its sources.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(vertical = 6.dp))
                            for (i in n.items) Column(Modifier.fillMaxWidth().pressable(enabled = Plain.safe(i.url), label = i.headline) { open(i.url) }.padding(vertical = 6.dp)) {
                                Text("[${i.n}] ${i.headline}", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
                                Text("${i.source} · ${i.at.take(10)}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                            }
                        }
                    }
                }
            }
            item { SectionTitle("Find stocks by the numbers", Modifier.padding(horizontal = 20.dp).padding(top = 12.dp)) }
            val sc = screen.data
            when {
                sc == null && screen.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(4) } }
                sc == null -> item { Box(Modifier.padding(20.dp)) { Problem(screen.error ?: "", screen::refresh) } }
                sc.unavailable || sc.rows.isEmpty() -> item { Text(sc.message ?: "No company numbers right now.", color = Pal.muted, modifier = Modifier.padding(20.dp)) }
                else -> {
                    item {
                        Column(Modifier.padding(horizontal = 20.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Input(ask, { ask = it.take(300) }, "Ask in plain words", Modifier.weight(1f), hint = "profitable tech stocks with a P/E under 20")
                                Spacer(Modifier.width(8.dp))
                                SoftButton("Find") {
                                    val text = ask.trim(); if (text.isEmpty()) return@SoftButton
                                    asking.run {
                                        val a = Api.post("/plain-research/ask", JSONObject().put("text", text).put("sectors", JSONArray(sc.sectors)))
                                        if (a.optBoolean("empty")) return@run a.optString("message")
                                        val (f, sec) = Plain.asked(a)
                                        filters.clear(); filters.putAll(f); sector = sec; understood = a
                                        null
                                    }
                                }
                            }
                            ActionResult(asking)
                            understood?.let { a ->
                                val u = a.optJSONArray("understood")?.let { x -> (0 until x.length()).map { x.optString(it) } }.orEmpty()
                                if (u.isNotEmpty()) Text("Understood as: " + u.joinToString(" · "), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp))
                                Text(a.optString("note"), style = MaterialTheme.typography.bodySmall, color = Pal.faint)
                            }
                            Text("${sc.rows.size} large US companies, from their ${sc.year} SEC filings and today's prices.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(vertical = 8.dp))
                            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                for ((name, p) in Plain.PRESETS) Pill(name, filters.toMap() == p) { filters.clear(); filters.putAll(p); understood = null }
                                Pill("Clear", false) { filters.clear(); sector = null; understood = null }
                            }
                            Spacer(Modifier.height(8.dp))
                            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Pill("Any sector", sector == null) { sector = null }
                                for (s in sc.sectors) Pill(s, sector == s) { sector = s }
                            }
                            TextButton(onClick = { showFilters = !showFilters }) { Text(if (showFilters) "Hide the numbers" else "Set each number (min and max)") }
                            if (showFilters) for (c in sc.criteria) Column(Modifier.padding(vertical = 4.dp)) {
                                Text("${c.name} (${c.unit})", style = MaterialTheme.typography.titleSmall)
                                Text(c.about, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                val (lo, hi) = filters[c.id] ?: (null to null)
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Input(lo?.let { Plain.one(it).removeSuffix(".0") } ?: "", { t -> filters[c.id] = t.toDoubleOrNull() to filters[c.id]?.second }, "min", Modifier.weight(1f), number = true)
                                    Input(hi?.let { Plain.one(it).removeSuffix(".0") } ?: "", { t -> filters[c.id] = filters[c.id]?.first to t.toDoubleOrNull() }, "max", Modifier.weight(1f), number = true)
                                }
                            }
                        }
                    }
                    val found = Plain.apply(sc, filters.toMap(), sector)
                    item { Text("${found.size} match${if (found.size == 1) "" else "es"}", style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) }
                    items(found.take(60), key = { "s:" + it.symbol }) { r ->
                        Row(Modifier.fillMaxWidth().pressable(label = r.symbol) { look(r.symbol) }.padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(r.symbol, style = MaterialTheme.typography.titleMedium)
                                Text("${r.name} · ${r.sector}", style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text("${Plain.cap(r.values["marketCap"])} · P/E ${Plain.one(r.values["pe"])}", style = MaterialTheme.typography.bodySmall.merge(Num))
                                val g = r.values["revenueGrowth"]
                                Text("Margin ${Plain.one(r.values["netMargin"], "%")} · Sales ${Plain.one(g, "%")}", style = MaterialTheme.typography.bodySmall.merge(Num), color = if ((g ?: 0.0) >= 0) Pal.muted else Pal.down)
                            }
                        }
                    }
                    item {
                        Text("Source: ${sc.source?.first ?: "SEC filings"}. Numbers are from the latest yearly filings and can be out of date. A stock passing a screen is not a recommendation. Tap a company to read its summary.",
                            style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp))
                        Spacer(Modifier.height(24.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun Bullets(title: String, lines: List<String>, plain: Boolean = false) {
    if (lines.isEmpty()) return
    Text(title, style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 10.dp, bottom = 4.dp))
    for (l in lines) Text(if (plain) l else "•  $l", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 2.dp))
}
