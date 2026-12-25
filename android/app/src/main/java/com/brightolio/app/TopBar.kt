package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject

/**
 * The website's top bar in the app (MOBILE-37 part 2).
 * - "Choose what this shows": Home's total value and today's change for the account in view, all accounts, or a
 *   group (GET /api/combined, as the website's header chip). Real money and test money are never added together:
 *   the server counts live money first and the test accounts only when there is none.
 * - Owner view: admins see the app as a plan or a business mode would (PUT /api/admin/preview-plan, password and
 *   confirmation as on the website); going back to the owner view needs neither.
 */
object TopBar {
    data class Scope(val key: String, val title: String, val sub: String)
    data class Figure(val label: String, val value: Double?, val today: Double?, val todayPct: Double?, val live: Boolean, val accounts: Int)

    /** The choices: the account in view, all accounts (with Alpaca accounts connected) and each group. */
    fun scopes(accounts: List<JSONObject>, groups: JSONArray?): List<Scope> {
        val alp = accounts.count { it.optString("id").startsWith("alpaca") && it.optBoolean("connected") }
        return buildList {
            add(Scope("view", "The account in view", "follows the account you switch to"))
            if (alp > 0) add(Scope("all", "All accounts", "$alp Alpaca account${if (alp == 1) "" else "s"}; real and test money never mixed"))
            for (g in groups?.objects().orEmpty()) {
                val n = g.optJSONArray("accounts")?.length() ?: 0
                add(Scope("g:" + g.optString("id"), g.optString("name"), "group · $n account${if (n == 1) "" else "s"}"))
            }
        }
    }

    /** Home's figure from GET /api/combined?view=…; null when it has no total. */
    fun figure(scope: String, d: JSONObject?): Figure? {
        val t = d?.optJSONObject("totals") ?: return null
        if (!t.has("equity")) return null
        val label = if (scope == "all") "All accounts" else d.optJSONObject("group")?.optString("name")?.ifBlank { null } ?: "Group"
        val counted = d.optJSONArray("accounts")?.objects().orEmpty().count { it.optBoolean("counted") }
        return Figure(label, t.num("equity"), t.num("dayPl"), t.num("dayPlPct"), d.optBoolean("live"), counted)
    }

    // ---- Owner view ----
    data class View(val key: String, val title: String)

    /** The previews: each plan from GET /api/config, then the two business modes. */
    fun views(config: JSONObject?): List<View> = buildList {
        add(View("", "Owner view"))
        config?.optJSONObject("plans")?.let { p -> for (k in p.keys()) add(View("plan:$k", "View as " + (p.optJSONObject(k)?.optString("name")?.ifBlank { null } ?: k))) }
        add(View("mode:software", "View as software only"))
        add(View("mode:adviser", "View as registered adviser"))
    }

    /** The preview in force, from /auth/me's user (previewPlan, previewAdviser). */
    fun current(user: JSONObject?): String {
        val plan = user?.optString("previewPlan")?.takeIf { it.isNotBlank() && it != "null" }
        val adv = user?.opt("previewAdviser")
        return when { plan != null -> "plan:$plan"; adv == true -> "mode:adviser"; adv == false -> "mode:software"; else -> "" }
    }

    /** The Owner view row's name, saying which preview is on. */
    fun label(user: JSONObject?): String {
        val c = current(user)
        return when {
            c.startsWith("plan:") -> "Owner view: previewing the " + c.removePrefix("plan:").replaceFirstChar { it.uppercase() } + " plan"
            c == "mode:adviser" -> "Owner view: previewing registered adviser"
            c == "mode:software" -> "Owner view: previewing software only"
            else -> "Owner view"
        }
    }

    /** The body for PUT /api/admin/preview-plan; back to the owner view needs no password. */
    fun body(key: String, password: String): JSONObject {
        if (key.isEmpty()) return JSONObject().put("plan", JSONObject.NULL)
        val (kind, v) = key.split(":", limit = 2).let { it[0] to it.getOrElse(1) { "" } }
        val o = if (kind == "plan") JSONObject().put("plan", v) else JSONObject().put("adviser", v == "adviser")
        return o.put("confirmed", true).put("password", password).put("confirm", password)
    }
}

/** A row in a choice sheet: a dot, the title and a line under it. */
@Composable
internal fun ChoiceRow(on: Boolean, title: String, sub: String?, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(if (on) MaterialTheme.colorScheme.primary.copy(alpha = 0.10f) else Color.Transparent)
            .pressable(label = title, onClick = onClick).padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(12.dp).clip(CircleShape).background(if (on) MaterialTheme.colorScheme.primary else Pal.faint.copy(alpha = 0.4f)))
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            if (!sub.isNullOrBlank()) Text(sub, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        }
    }
}

/** "Choose what this shows" for Home's total value and today's change. */
@Composable
internal fun ScopeChoices(onPicked: () -> Unit) {
    val app = LocalApp.current
    val alp = app.accounts.any { it.optString("id").startsWith("alpaca") }
    val groups = rememberLoaded(alp, cache = "combined-groups") { if (alp) Api.arr("/combined/groups") else JSONArray() }.data
    val list = TopBar.scopes(app.accounts, groups)
    if (list.size < 2) return
    Text("Show on Home: total value (holdings and cash) and today's change", style = MaterialTheme.typography.labelMedium, color = Pal.muted, modifier = Modifier.padding(top = 14.dp, bottom = 6.dp))
    for (s in list) ChoiceRow(s.key == app.hdrScope, s.title, s.sub) { app.scope(s.key); onPicked() }
}

/** Owner view: see the app as each plan or business mode does. Admins only. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OwnerViewSheet(onClose: () -> Unit) {
    ModalBottomSheet(onDismissRequest = onClose, containerColor = MaterialTheme.colorScheme.surface) { OwnerViewChoices(onClose) }
}

/** The Owner view choices (inside the sheet). */
@Composable
internal fun OwnerViewChoices(onClose: () -> Unit) {
    val app = LocalApp.current
    val act = rememberAction()
    val cfg = rememberLoaded("config") { Api.obj("/config") }.data
    val cur = TopBar.current(app.user)
    var asking by remember { mutableStateOf<TopBar.View?>(null) }
    fun apply(key: String, pw: String) = act.run {
        AdminAsk.guarded { Api.call("PUT", "/admin/preview-plan", TopBar.body(key, pw)) }
        Api.obj("/auth/me").optJSONObject("user")?.let { app.user = it }
        app.version++
        onClose()
        if (key.isEmpty()) "Back to the owner view" else "Preview on. Pick Owner view to go back."
    }
    Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 24.dp).navigationBarsPadding().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text("Owner view", style = MaterialTheme.typography.headlineSmall)
        Text("See Brightolio as a plan or a business mode shows it. Only you see the preview.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(bottom = 10.dp))
        for (v in TopBar.views(cfg)) ChoiceRow(v.key == cur, v.title, null) { if (v.key == cur) onClose() else if (v.key.isEmpty()) apply("", "") else asking = v }
        ActionResult(act)
    }
    asking?.let { v ->
        PasswordConfirm(
            v.title,
            if (v.key.startsWith("mode:")) "Pages show the site as it looks in this business mode (fees, wording, what strategies may do). It is a preview for you only."
            else "Pages show the site as this plan sees it. It is a preview for you only; nothing about your account changes.",
            "Start preview", onDismiss = { asking = null },
        ) { pw -> asking = null; apply(v.key, pw) }
    }
}
