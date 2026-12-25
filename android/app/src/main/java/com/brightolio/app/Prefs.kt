package com.brightolio.app

import android.content.Context
import android.content.SharedPreferences

/**
 * The app's own settings, kept on the phone: the theme, the app lock, the watchlist, recent searches,
 * the account last used and whether the welcome tour was seen. Nothing here is secret (the session is in
 * TokenStore, encrypted).
 */
class Prefs private constructor(private val p: SharedPreferences) {
    companion object {
        @Volatile private var one: Prefs? = null
        fun of(ctx: Context): Prefs = one ?: synchronized(this) {
            one ?: Prefs(ctx.applicationContext.getSharedPreferences("app", Context.MODE_PRIVATE)).also { one = it }
        }
        val DEFAULT_WATCH = listOf("SPY", "QQQ", "AAPL", "MSFT", "NVDA", "BTC/USD")
    }

    var theme: ThemeMode
        get() = runCatching { ThemeMode.valueOf(p.getString("theme", null) ?: "System") }.getOrDefault(ThemeMode.System)
        set(v) = p.edit().putString("theme", v.name).apply()

    /** Ask for the fingerprint, face or screen lock when the app opens. */
    var appLock: Boolean
        get() = p.getBoolean("lock", false)
        set(v) = p.edit().putBoolean("lock", v).apply()


    /** Settings → Layout: Automatic, Terminal (the 4-inch terminal and short screens) or Standard. */
    var layout: LayoutMode
        get() = runCatching { LayoutMode.valueOf(p.getString("layout", null) ?: "Auto") }.getOrDefault(LayoutMode.Auto)
        set(v) = p.edit().putString("layout", v.name).apply()

    /** Settings → Terminal kiosk: pin Brightolio to the screen (Kiosk.kt). */
    var kiosk: Boolean
        get() = p.getBoolean("kiosk", false)
        set(v) = p.edit().putBoolean("kiosk", v).apply()

    /** Settings → Keep the screen on while Brightolio is open. */
    var keepAwake: Boolean
        get() = p.getBoolean("awake", false)
        set(v) = p.edit().putBoolean("awake", v).apply()

    /** Hide amounts (for using the app in public): Settings → Hide amounts. */
    var hideAmounts: Boolean
        get() = p.getBoolean("hide", false)
        set(v) = p.edit().putBoolean("hide", v).apply()

    var account: String
        get() = p.getString("account", null) ?: "paper"
        set(v) = p.edit().putString("account", v).apply()

    /** What Home's total shows: "view" (the account in view), "all" or "g:<group id>" (MOBILE-37). */
    var hdrScope: String
        get() = p.getString("hdrScope", null) ?: "view"
        set(v) = p.edit().putString("hdrScope", v).apply()

    /** The beta notice this member closed on this phone (Beta.key of its text, MOBILE-36). */
    var betaClosed: String?
        get() = p.getString("betaClosed", null)
        set(v) = p.edit().putString("betaClosed", v).apply()

    /** Get started has been shown (or skipped) on this phone (MOBILE-30). */
    var guided: Boolean
        get() = p.getBoolean("guided", false)
        set(v) = p.edit().putBoolean("guided", v).apply()

    var welcomed: Boolean
        get() = p.getBoolean("welcomed", false)
        set(v) = p.edit().putBoolean("welcomed", v).apply()

    var watchlist: List<String>
        get() = p.getString("watch", null)?.split(",")?.filter { it.isNotBlank() } ?: DEFAULT_WATCH
        set(v) = p.edit().putString("watch", v.distinct().joinToString(",")).apply()

    /** Whether this phone's watchlist was merged once into the account's "My watchlist" (GET/POST /api/watchlists). */
    var watchSynced: Boolean
        get() = p.getBoolean("watchSynced", false)
        set(v) = p.edit().putBoolean("watchSynced", v).apply()

    var recent: List<String>
        get() = p.getString("recent", null)?.split(",")?.filter { it.isNotBlank() } ?: emptyList()
        set(v) = p.edit().putString("recent", v.distinct().take(8).joinToString(",")).apply()

    fun remember(symbol: String) { recent = listOf(symbol) + recent }
}
