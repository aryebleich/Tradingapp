package com.brightolio.app

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONObject

/**
 * Links in Brightolio's texts, emails and notifications (MOBILE-24). https://app.brightolio.com/app#/…
 * opens the app (Android App Links, verified by /.well-known/assetlinks.json); [route] picks the screen.
 * A link only moves around the app: a trade link opens the order ticket, which still needs Review and
 * Confirm.
 */
object Links {
    /** The site path of an app link ("/app#/strategies"), or null for anything that isn't ours. */
    fun pathOf(url: String?, base: String): String? {
        val u = runCatching { java.net.URI(url ?: return null) }.getOrNull() ?: return null
        val host = runCatching { java.net.URI(base).host }.getOrNull() ?: return null
        if (u.scheme != "https" || !u.host.equals(host, ignoreCase = true)) return null
        val path = u.rawPath.orEmpty().ifEmpty { "/" }
        if (path != "/app" && !path.startsWith("/app/")) return null
        // Back from a broker's sign-in in the browser tab (SNAP-02): the answer rides in the query, and the website's page finishes it.
        if (u.rawQuery.orEmpty().startsWith("snap=")) return "/app?" + u.rawQuery
        return "/app" + (u.rawFragment?.let { "#$it" } ?: "")
    }

    sealed interface Target {
        data class Tab(val tab: com.brightolio.app.Tab) : Target
        data class Asset(val symbol: String) : Target
        data class Trade(val symbol: String) : Target
        data class Open(val screen: Screen) : Target
    }

    private val SYMBOL = Regex("^[A-Z0-9.\\-]{1,12}(/[A-Z]{3,4})?$")
    private fun symbolOf(path: String) = path.substringAfter("?", "").split("&").firstOrNull { it.startsWith("symbol=") }
        ?.substringAfter("=")?.let { java.net.URLDecoder.decode(it, "UTF-8").uppercase() }?.takeIf { SYMBOL.matches(it) }

    /** Where a site path goes in the app. */
    fun target(path: String): Target {
        val route = path.substringBefore('?')
        if (path.startsWith("/app?snap=")) return Target.Open(Screen.Web(path))
        return when (route) {
            "/app", "/app#", "/app#/", "/app#/dashboard" -> Target.Tab(Tab.Home)
            "/app#/orders", "/app#/positions" -> Target.Tab(Tab.Activity)
            "/app#/markets" -> Target.Tab(Tab.Markets)
            "/app#/account" -> Target.Tab(Tab.Account)
            "/app#/inbox" -> Target.Open(Screen.Inbox)
            "/app#/chart", "/app#/analyze" -> symbolOf(path)?.let { Target.Asset(it) } ?: Target.Tab(Tab.Markets)
            "/app#/trade" -> symbolOf(path)?.let { Target.Trade(it) } ?: Target.Tab(Tab.Home)
            else -> Target.Open(Native.screenFor(path) ?: Screen.Web(path))
        }
    }

    fun route(app: AppState, path: String) {
        when (val t = target(path)) {
            is Target.Tab -> { app.stack.clear(); app.tab = t.tab }
            is Target.Asset -> app.asset(t.symbol)
            is Target.Trade -> app.trade(t.symbol)
            is Target.Open -> app.open(t.screen)
        }
    }
}

/** One of the member's updates from GET /api/inbox. */
data class Message(val id: Long, val kind: String, val title: String, val body: String, val link: String, val atMs: Long?, val read: Boolean)

object Inbox {
    fun parse(o: JSONObject): Pair<List<Message>, Int> = o.optJSONArray("messages")?.objects().orEmpty().map { m ->
        Message(
            m.optLong("id"), m.optString("kind"), m.optString("title").ifBlank { "Brightolio" }, m.optString("body"), m.optString("link"),
            m.opt("at")?.let { a -> (a as? Number)?.toLong() ?: runCatching { java.time.Instant.parse(a.toString().let { s -> if (s.contains('T')) s else s.replace(' ', 'T') + "Z" }).toEpochMilli() }.getOrNull() },
            m.optBoolean("read"),
        )
    } to o.optInt("unread")

    /** The kind as a short word on the card. */
    fun kindWord(k: String) = when (k) {
        "alerts" -> "Alert"; "orders", "trades" -> "Order"; "strategies" -> "Strategy"; "account" -> "Account"
        "news" -> "News"; "security" -> "Security"; "billing" -> "Billing"; else -> k.replaceFirstChar { it.uppercase() }.ifBlank { "Update" }
    }

    /** A message's link as a site path ("/app#/…"), whether it was saved whole or as a path. */
    fun pathOfLink(link: String): String? = when {
        link.isBlank() -> null
        link.startsWith("/app") -> link
        else -> Links.pathOf(link, Api.base)
    }
}

/** Your updates: the same list as the website's inbox; tap one to open what it is about. */
@Composable
fun InboxScreen() {
    val app = LocalApp.current
    val d = rememberLoaded("inbox", app.version) { Inbox.parse(Api.obj("/inbox?limit=50")) }
    val scope = rememberCoroutineScope()
    var readIds by remember { mutableStateOf(setOf<Long>()) }
    var allRead by remember { mutableStateOf(false) }
    val list = d.data?.first.orEmpty()
    val unread = if (allRead) 0 else list.count { !it.read && it.id !in readIds }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Updates") { app.back() }
        when {
            d.data == null && d.error != null -> Problem(d.error!!) { d.refresh() }
            d.data == null -> SkeletonRows(6)
            list.isEmpty() -> Empty(Icons.Outlined.Inbox, "No updates yet", "Alerts, filled orders and strategy news show up here, the same as in your texts and on the website.")
            else -> LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 20.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                item {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(if (unread == 0) "All read" else "$unread unread", style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.weight(1f))
                        if (unread > 0) SoftButton("Mark all read") {
                            allRead = true
                            scope.launch { runCatching { Api.post("/inbox/read", JSONObject().put("all", true)) } }
                        }
                    }
                }
                items(list, key = { it.id }) { m ->
                    val isRead = allRead || m.read || m.id in readIds
                    Glass(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).pressable(scaleTo = 0.99f, label = m.title) {
                        if (!isRead) { readIds = readIds + m.id; scope.launch { runCatching { Api.post("/inbox/read", JSONObject().put("ids", org.json.JSONArray().put(m.id))) } } }
                        Inbox.pathOfLink(m.link)?.let { p -> if (p != "/app" && p != "/app#/inbox") Links.route(app, p) }
                    }) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.size(8.dp).clip(CircleShape).background(if (isRead) Color.Transparent else MaterialTheme.colorScheme.primary))
                            Spacer(Modifier.width(8.dp))
                            Tag(Inbox.kindWord(m.kind), Pal.muted)
                            Spacer(Modifier.weight(1f))
                            Text(Fmt.ago(m.atMs), style = MaterialTheme.typography.labelMedium, color = Pal.faint)
                        }
                        Spacer(Modifier.height(8.dp))
                        Text(m.title, style = MaterialTheme.typography.titleMedium, fontWeight = if (isRead) FontWeight.Medium else FontWeight.SemiBold)
                        if (m.body.isNotBlank()) Text(m.body, style = MaterialTheme.typography.bodyMedium, color = Pal.muted, maxLines = 4, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 4.dp))
                    }
                }
            }
        }
    }
}
