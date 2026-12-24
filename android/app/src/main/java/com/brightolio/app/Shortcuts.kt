package com.brightolio.app

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.runtime.mutableStateOf
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat

/**
 * App shortcuts (long-press the icon): Trade, Search, Watchlist from res/xml/shortcuts.xml, and the last
 * stocks you opened, added as they are opened. Each one is brightolio://open?go=..., sent only as an
 * explicit intent to MainActivity (there is no browsable filter for it). Opening one only moves around
 * the app: nothing is ever ordered from a shortcut.
 */
object Shortcuts {
    sealed interface Go {
        data object Trade : Go
        data object Search : Go
        data object Watchlist : Go
        data class Asset(val symbol: String) : Go
        /** An app link from a text, email or notification: a site path such as "/app#/strategies". */
        data class Link(val path: String) : Go
    }

    private val SYMBOL = Regex("^[A-Z0-9.\\-]{1,12}(/[A-Z]{3,4})?$")

    /** The shortcut a link asks for, or null for anything else. */
    fun parse(link: String?): Go? {
        val u = runCatching { java.net.URI(link ?: return null) }.getOrNull() ?: return null
        if (u.scheme != "brightolio" || u.host != "open") return null
        val q = (u.rawQuery ?: "").split("&").mapNotNull { it.split("=", limit = 2).takeIf { p -> p.size == 2 } }
            .associate { (k, v) -> k to java.net.URLDecoder.decode(v, "UTF-8") }
        return when (q["go"]) {
            "trade" -> Go.Trade
            "search" -> Go.Search
            "watchlist" -> Go.Watchlist
            "asset" -> q["symbol"]?.uppercase()?.takeIf { SYMBOL.matches(it) }?.let { Go.Asset(it) }
            else -> null
        }
    }

    fun assetLink(symbol: String) = "brightolio://open?go=asset&symbol=" + java.net.URLEncoder.encode(symbol.uppercase(), "UTF-8")

    /** Waiting for the signed-in screen to pick it up (a shortcut can arrive before sign-in or unlock). */
    val pending = mutableStateOf<Go?>(null)

    /** Runs a shortcut on the signed-in app. */
    fun run(app: AppState, go: Go) {
        when (go) {
            Go.Trade -> app.trade(null)
            Go.Search -> app.open(Screen.Search)
            Go.Watchlist -> app.open(Screen.Watchlist)
            is Go.Asset -> app.asset(go.symbol)
            is Go.Link -> Links.route(app, go.path)
        }
    }

    /** Adds a stock you opened to the icon's long-press menu; the launcher keeps the most recent few. */
    fun recent(ctx: Context, symbol: String) {
        val s = symbol.uppercase().takeIf { SYMBOL.matches(it) } ?: return
        runCatching {
            val info = ShortcutInfoCompat.Builder(ctx, "asset-$s")
                .setShortLabel(s).setLongLabel("$s price and chart")
                .setIcon(IconCompat.createWithResource(ctx, R.drawable.shortcut_chart))
                .setIntent(Intent(Intent.ACTION_VIEW, Uri.parse(assetLink(s))).setClass(ctx, MainActivity::class.java))
                .build()
            ShortcutManagerCompat.pushDynamicShortcut(ctx, info)
        }
    }
}
