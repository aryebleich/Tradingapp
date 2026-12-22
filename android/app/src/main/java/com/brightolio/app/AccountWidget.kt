package com.brightolio.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.text.DateFormat
import java.util.Date

/** What the home-screen widget shows, worked out apart from Android so it can be tested. */
data class WidgetText(val title: String, val value: String, val day: String, val up: Boolean?, val strategies: String, val updated: String)

object WidgetData {
    const val HIDDEN = "•••••"

    /** A strategy line: "Trio on · Breakout off"; null when neither could be read. */
    fun strategies(trio: Boolean?, orb: Boolean?, orbLive: Boolean = false): String = listOfNotNull(
        trio?.let { "ETF trio ${if (it) "on" else "off"}" },
        orb?.let { "Breakout ${if (it) (if (orbLive) "on, live" else "on") else "off"}" },
    ).joinToString(" · ").ifBlank { "Strategies: open the app" }

    /**
     * Amounts are hidden when the member hides them in the app or uses the app lock: a home screen is on show
     * to anyone who picks up the phone.
     */
    fun text(signedIn: Boolean, accountName: String, live: Boolean, a: Account?, hide: Boolean, strategies: String, now: Long, error: Boolean = false): WidgetText {
        val title = "Brightolio · $accountName" + if (live) " (real money)" else ""
        if (!signedIn) return WidgetText("Brightolio", "Sign in", "Open the app to see your account", null, "", "")
        val at = "Updated " + DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(now))
        if (a == null) return WidgetText(title, "-", if (error) "Could not update; tap to open" else "Loading…", null, strategies, if (error) "" else at)
        val day = a.day
        return WidgetText(
            title, if (hide) HIDDEN else Fmt.money(a.equity),
            when { day == null -> "Today: -"; hide -> "Today: " + (Fmt.pct(a.dayPct).ifBlank { if (day >= 0) "up" else "down" }); else -> "Today: " + Fmt.signed(day) + (a.dayPct?.let { " (${Fmt.pct(it)})" } ?: "") },
            day?.let { it >= 0 }, strategies, at,
        )
    }
}

/** The "Brightolio account" home-screen widget: account value, today's P&L and the two strategies. Tap to open. */
class AccountWidget : AppWidgetProvider() {
    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        val done = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try { refreshNow(ctx, mgr, ids) } finally { done.finish() }
        }
    }

    companion object {
        /** Asks every placed widget to update; the app calls this each time it opens. */
        fun refresh(ctx: Context) {
            val mgr = AppWidgetManager.getInstance(ctx)
            val ids = mgr.getAppWidgetIds(ComponentName(ctx, AccountWidget::class.java))
            if (ids.isNotEmpty()) ctx.sendBroadcast(Intent(ctx, AccountWidget::class.java).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids))
        }

        private suspend fun refreshNow(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
            Api.init(ctx)
            val prefs = Prefs.of(ctx)
            val signedIn = Api.token != null
            val account = prefs.account
            var acct: Account? = null; var err = false; var name = if (account == "paper") "Paper" else account.replaceFirstChar { it.uppercase() }
            var live = false; var trio: Boolean? = null; var orb: Boolean? = null; var orbLive = false
            if (signedIn) withTimeoutOrNull(20_000) {
                try { acct = Repo.account(account); live = acct?.live == true } catch (_: Exception) { err = true }
                try { Api.arr("/accounts").objects().firstOrNull { it.optString("id") == account }?.let { name = it.optString("name").take(16).ifBlank { name } } } catch (_: Exception) {}
                try { trio = Api.obj("/levtrio").optJSONObject("config")?.optBoolean("enabled") } catch (_: Exception) {}
                try { val c = Api.obj("/levorb").optJSONObject("config") ?: JSONObject(); orb = c.optBoolean("enabled"); orbLive = c.optString("mode") == "live" && c.optBoolean("liveConfirmed") } catch (_: Exception) {}
            } ?: run { err = true }
            val t = WidgetData.text(signedIn, name, live, acct, prefs.hideAmounts || prefs.appLock, WidgetData.strategies(trio, orb, orbLive), System.currentTimeMillis(), err)
            val v = RemoteViews(ctx.packageName, R.layout.widget_account).apply {
                setTextViewText(R.id.w_title, t.title)
                setTextViewText(R.id.w_value, t.value)
                setTextViewText(R.id.w_day, t.day)
                setTextColor(R.id.w_day, when (t.up) { true -> 0xFF22C55E.toInt(); false -> 0xFFF43F5E.toInt(); null -> 0xFFB4C0DC.toInt() })
                setTextViewText(R.id.w_strategies, t.strategies)
                setTextViewText(R.id.w_updated, t.updated)
                val open = PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
                setOnClickPendingIntent(R.id.w_root, open)
            }
            mgr.updateAppWidget(ids, v)
        }
    }
}
