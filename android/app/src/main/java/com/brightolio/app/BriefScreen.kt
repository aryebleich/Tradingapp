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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/**
 * The weekly money brief (MOBILE-31), the website's #/brief: once a week, everything linked written up in
 * plain English from the member's own numbers (GET /api/brief, POST /api/brief/write, PUT /api/brief/email),
 * and "Your holdings today" (GET /api/mybrief, free for everyone): today's moves, sectors, earnings in the
 * next 7 days and headlines about the member's names. Facts, never advice. The brief is an add-on: when it is
 * switched off, the screen says so and still shows the holdings card.
 */
object Brief {
    data class Week(val week: String, val headline: String, val paragraphs: List<String>, val watch: List<String>, val byAi: Boolean,
                    val netWorth: Double?, val change: Double?, val moneyIn: Double?, val moneyOut: Double?)
    data class Page(val latest: Week?, val thisWeek: String, val email: Boolean, val past: List<Pair<String, String>>)
    data class Row(val symbol: String, val held: Boolean, val weight: Double?, val price: Double?, val change: Double?, val sector: String)
    data class Today(val empty: Boolean, val lines: List<String>, val rows: List<Row>, val earnings: List<String>, val headlines: List<Triple<String, String, String>>, val note: String)

    private fun JSONObject.num(k: String): Double? = if (isNull(k) || !has(k)) null else optDouble(k).takeUnless { it.isNaN() }
    private fun strs(a: JSONArray?) = if (a == null) emptyList() else (0 until a.length()).map { a.optString(it) }.filter { it.isNotBlank() }
    private fun objs(a: JSONArray?) = if (a == null) emptyList() else (0 until a.length()).mapNotNull { a.optJSONObject(it) }

    fun week(b: JSONObject?): Week? {
        if (b == null || b.optString("week").isBlank()) return null
        val d = b.optJSONObject("data") ?: JSONObject()
        return Week(b.optString("week"), b.optString("headline"), strs(b.optJSONArray("paragraphs")), strs(b.optJSONArray("watch")), b.optBoolean("byAi"),
            d.num("netWorth"), d.num("netWorthChange"), d.num("moneyIn"), d.num("moneyOut"))
    }

    fun page(o: JSONObject) = Page(week(o.optJSONObject("latest")), o.optString("thisWeek"), o.optBoolean("email"),
        objs(o.optJSONArray("past")).map { it.optString("week") to it.optString("headline") })

    fun today(o: JSONObject) = Today(
        o.optBoolean("empty"), strs(o.optJSONArray("lines")),
        objs(o.optJSONArray("rows")).map { Row(it.optString("symbol"), it.optBoolean("held"), it.num("weightPct"), it.num("price"), it.num("changePct"), it.optString("sector")) },
        objs(o.optJSONArray("earnings")).map { e -> "${e.optString("symbol")} · ${Income.day(e.optString("date"))}" + e.optString("when").let { if (it.isBlank()) "" else " ($it)" } },
        objs(o.optJSONArray("headlines")).map { Triple(it.optString("symbol"), it.optString("title"), it.optString("url")) },
        o.optString("note"),
    )

    /** "Week of December 21, 2026". */
    fun weekOf(iso: String): String = runCatching {
        "Week of " + java.time.LocalDate.parse(iso).format(java.time.format.DateTimeFormatter.ofPattern("MMMM d, yyyy", Locale.US))
    }.getOrDefault(iso)

    /** The add-on is switched off for this member (the server's 403 with its add-on wording). */
    fun isOff(e: ApiException) = e.status == 403 && e.message.orEmpty().contains("switched off")
}

@Composable
fun BriefScreen() {
    val app = LocalApp.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var week by remember { mutableStateOf<String?>(null) }
    var off by remember { mutableStateOf(false) }
    val page = rememberLoaded(app.version) {
        try { Brief.page(Api.obj("/brief")).also { off = false } } catch (e: ApiException) { if (Brief.isOff(e)) { off = true; null } else throw e }
    }
    val past = rememberLoaded(week) { week?.let { Brief.week(Api.obj("/brief/week/$it")) } }
    val today = rememberLoaded(app.version) { Brief.today(Api.obj("/mybrief")) }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<String?>(null) }
    var email by remember(page.data) { mutableStateOf(page.data?.email == true) }

    Column(Modifier.fillMaxSize()) {
        BackHeader("Weekly money brief") { if (week != null) week = null else app.back() }
        PullToRefreshBox(isRefreshing = (page.busy && page.data != null) || (today.busy && today.data != null), onRefresh = { page.refresh(); today.refresh() }, modifier = Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize()) {
                item {
                    Text("Once a week, everything you have linked, written up in plain English: what changed and why. Facts from your own accounts, never advice.",
                        style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp))
                }
                when {
                    off -> item {
                        Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
                            Text("The weekly brief is switched off", style = MaterialTheme.typography.titleSmall)
                            Text("It is an add-on. Turn it on in Settings → Add-ons on the full page; your holdings today are below either way.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                            SoftButton("Open add-ons", Modifier.padding(top = 10.dp).fillMaxWidth()) { app.open(Screen.Web("/app#/settings?web=1")) }
                        }
                    }
                    page.data == null && page.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(4) } }
                    page.data == null -> item { Box(Modifier.padding(20.dp)) { Problem(page.error ?: "", page::refresh) } }
                    else -> {
                        val p = page.data!!
                        val shown = if (week != null) past.data else p.latest
                        item {
                            if (week != null && past.data == null && past.error == null) Box(Modifier.padding(20.dp)) { SkeletonRows(3) }
                            else if (shown == null) Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
                                Text("No brief yet. Write this week's now: it reads your linked accounts, banks, cards, crypto and other investments.", style = MaterialTheme.typography.bodyMedium)
                            } else WeekCard(shown, app.hide)
                        }
                        if (week == null) {
                            item { Banner(err, Pal.down, Modifier.padding(horizontal = 20.dp, vertical = 4.dp)) }
                            item {
                                GradientButton(if (p.latest?.week == p.thisWeek) "Write this week's again" else "Write this week's brief", Modifier.padding(horizontal = 20.dp, vertical = 6.dp), busy = busy) {
                                    busy = true; err = null
                                    scope.launch {
                                        try { Api.post("/brief/write", JSONObject().put("force", p.latest?.week == p.thisWeek)); page.refresh() }
                                        catch (e: ApiException) { err = e.message } finally { busy = false }
                                    }
                                }
                            }
                            item {
                                Row(Modifier.padding(horizontal = 20.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Text("Email it to me every Monday morning", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                                    Switch(email, onCheckedChange = { on ->
                                        email = on
                                        scope.launch { try { Api.call("PUT", "/brief/email", JSONObject().put("on", on)) } catch (e: ApiException) { email = !on; err = e.message } }
                                    })
                                }
                            }
                            if (p.past.isNotEmpty()) {
                                item { SectionTitle("Earlier weeks", Modifier.padding(horizontal = 20.dp).padding(top = 8.dp)) }
                                items(p.past.take(12), key = { "w" + it.first }) { (w, h) ->
                                    Column(Modifier.fillMaxWidth().pressable(scaleTo = 0.99f, label = w) { week = w }.padding(horizontal = 20.dp, vertical = 8.dp)) {
                                        Text(Brief.weekOf(w), style = MaterialTheme.typography.labelMedium, color = Pal.muted)
                                        Text(h, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                    }
                                }
                            }
                        }
                    }
                }
                if (week == null) {
                    item { SectionTitle("Your holdings today", Modifier.padding(horizontal = 20.dp).padding(top = 12.dp)) }
                    val t = today.data
                    when {
                        t == null && today.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(4) } }
                        t == null -> item { Box(Modifier.padding(20.dp)) { Problem(today.error ?: "", today::refresh) } }
                        t.empty -> item { Text("Nothing held on the practice account and no watchlist yet.", style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) }
                        else -> {
                            items(t.lines) { l -> Text("•  $l", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(horizontal = 20.dp, vertical = 3.dp)) }
                            items(t.rows, key = { "r" + it.symbol }) { r ->
                                Row(Modifier.fillMaxWidth().pressable(scaleTo = 0.99f, label = r.symbol) { app.asset(r.symbol) }.padding(horizontal = 20.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    TickerBadge(r.symbol, 36.dp)
                                    Spacer(Modifier.width(10.dp))
                                    Column(Modifier.weight(1f)) {
                                        Text(r.symbol, style = MaterialTheme.typography.titleSmall)
                                        Text(listOfNotNull(r.sector.takeIf { it.isNotBlank() }, if (r.held) r.weight?.let { String.format(Locale.US, "%.1f%% of holdings", it) } else "Watching").joinToString(" · "),
                                            style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    }
                                    Column(horizontalAlignment = Alignment.End) {
                                        Text(Fmt.price(r.price), style = MaterialTheme.typography.titleSmall.merge(Num))
                                        r.change?.let { Text(Picks.pct(it), style = MaterialTheme.typography.bodySmall.merge(Num), color = if (it >= 0) Pal.up else Pal.down) }
                                    }
                                }
                            }
                            if (t.earnings.isNotEmpty()) item {
                                Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
                                    Text("Earnings in the next 7 days", style = MaterialTheme.typography.titleSmall)
                                    t.earnings.forEach { Text(it, style = MaterialTheme.typography.bodyMedium, color = Pal.muted) }
                                }
                            }
                            if (t.headlines.isNotEmpty()) item {
                                Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
                                    Text("Headlines from the last day", style = MaterialTheme.typography.titleSmall)
                                    t.headlines.take(8).forEach { (s, title, url) ->
                                        Text("$s  ·  $title", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary, maxLines = 2, overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.padding(vertical = 4.dp).pressable(scaleTo = 0.98f, label = title) { if (url.startsWith("https://")) openWeb(ctx, url) })
                                    }
                                }
                            }
                            if (t.note.isNotBlank()) item { Text(t.note, style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) }
                        }
                    }
                }
                item { Spacer(Modifier.height(24.dp)) }
            }
        }
    }
}

@Composable
private fun WeekCard(b: Brief.Week, hide: Boolean) {
    fun m(v: Double?) = if (hide) "••••" else Fmt.money(v)
    val up = Pal.up; val down = Pal.down
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
        Text(Brief.weekOf(b.week) + if (b.byAi) " · written by AI from your numbers" else "", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
        Text(b.headline, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 6.dp, bottom = 8.dp))
        b.paragraphs.forEach { Text(it, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(bottom = 8.dp)) }
        if (b.watch.isNotEmpty()) {
            Text("To keep an eye on", style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 4.dp))
            b.watch.forEach { Text("•  $it", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 2.dp)) }
        }
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) { Text("Net worth", style = MaterialTheme.typography.labelMedium, color = Pal.faint); Text(m(b.netWorth), style = MaterialTheme.typography.titleSmall.merge(Num)) }
            Column(Modifier.weight(1f)) {
                Text("Since the last brief", style = MaterialTheme.typography.labelMedium, color = Pal.faint)
                Text(if (hide) "••••" else b.change?.let { Fmt.signed(it) } ?: "-", style = MaterialTheme.typography.titleSmall.merge(Num), color = when { hide || b.change == null -> Pal.muted; b.change >= 0 -> up; else -> down })
            }
        }
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) { Text("Money in (week)", style = MaterialTheme.typography.labelMedium, color = Pal.faint); Text(m(b.moneyIn), style = MaterialTheme.typography.titleSmall.merge(Num)) }
            Column(Modifier.weight(1f)) { Text("Money out (week)", style = MaterialTheme.typography.labelMedium, color = Pal.faint); Text(m(b.moneyOut), style = MaterialTheme.typography.titleSmall.merge(Num)) }
        }
    }
}
