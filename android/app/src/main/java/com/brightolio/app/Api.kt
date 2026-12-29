package com.brightolio.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import java.text.NumberFormat
import java.util.Locale
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlin.random.Random

/** A failed call: the server's message, the HTTP status, and its JSON answer when there is one (for example the Admin security question). */
class ApiException(message: String, val status: Int, val data: JSONObject? = null) : Exception(message)

/** The Brightolio API over HTTPS. The session token is kept encrypted with a key in the Android Keystore. */
object Api {
    /** The site (BuildConfig.BASE_URL). Only the screenshot tests point it at a local fake. */
    @Volatile
    var base: String = BuildConfig.BASE_URL
        internal set
    private const val COOKIE = "qp_sid"

    /** The session cookie header for a long-lived stream (CommsScreen), or null when signed out. */
    fun cookieHeader(): String? = token?.let { "$COOKIE=$it" }
    private var store: TokenStore? = null

    @Volatile
    var token: String? = null
        private set

    fun init(ctx: Context) {
        if (store == null) {
            store = TokenStore(ctx.applicationContext)
            token = store?.load()
        }
    }

    fun forget() {
        token = null
        store?.clear()
        LoadedCache.clear()
    }

    fun remember(t: String) {
        token = t
        store?.save(t)
    }

    /** One call. A "busy" answer (503 with shed) is tried again quietly up to [Shed.TRIES] times. */
    /** EMAIL-01 and SEC-30: the server asked for the email code, or for two-factor set-up, before a change; App reads the account again and opens that screen. */
    val confirmNeeded = androidx.compose.runtime.mutableStateOf(false)

    suspend fun call(method: String, path: String, body: JSONObject? = null): Any? = withContext(Dispatchers.IO) {
        for (attempt in 0..Shed.TRIES) {
            val r = once(method, path, body)
            if (Shed.isShed(r.status, r.text)) {
                if (attempt < Shed.TRIES) delay(Shed.waitMs(r.retryAfter, attempt, Random.nextLong(0, 400)))
                continue
            }
            val t = r.text.trim()
            val parsed: Any? = when {
                t.startsWith("{") -> runCatching { JSONObject(t) }.getOrNull()
                t.startsWith("[") -> runCatching { JSONArray(t) }.getOrNull()
                else -> null
            }
            if (r.status >= 400) {
                if (r.status == 403 && (parsed as? JSONObject)?.let { it.optBoolean("confirmEmail") || it.optBoolean("mfaSetupRequired") } == true) confirmNeeded.value = true
                val msg = (parsed as? JSONObject)?.optString("error").orEmpty()
                throw ApiException(msg.ifBlank { "Something went wrong (${r.status})" }, r.status, parsed as? JSONObject)
            }
            return@withContext parsed
        }
        // Still busy after every retry: a calm note (the screen offers Try again), never an error code.
        throw ApiException(Shed.TEXT, 503)
    }

    private class Answer(val status: Int, val text: String, val retryAfter: String?)

    private fun once(method: String, path: String, body: JSONObject?): Answer {
        val c = URL(base + "/api" + path).openConnection() as HttpURLConnection
        try {
            c.requestMethod = method
            c.connectTimeout = 15000
            c.readTimeout = 30000
            c.instanceFollowRedirects = false
            c.setRequestProperty("Accept", "application/json")
            c.setRequestProperty("X-Requested-With", "qp")
            c.setRequestProperty("User-Agent", "BrightolioAndroid/" + BuildConfig.VERSION_NAME)
            token?.let { c.setRequestProperty("Cookie", "$COOKIE=$it") }
            if (body != null) {
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json")
                c.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            val status = c.responseCode
            // A new or renewed session arrives as a cookie.
            for ((k, values) in c.headerFields) {
                if (k == null || !k.equals("Set-Cookie", ignoreCase = true)) continue
                for (h in values) {
                    val m = Regex("^$COOKIE=([^;]*)").find(h) ?: continue
                    val v = m.groupValues[1]
                    if (v.isEmpty()) forget() else remember(v)
                }
            }
            val stream = if (status >= 400) c.errorStream else c.inputStream
            val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
            return Answer(status, text, c.getHeaderField("Retry-After"))
        } catch (e: IOException) {
            throw ApiException("Could not reach Brightolio. Check your internet connection.", 0)
        } finally {
            c.disconnect()
        }
    }

    /**
     * An open server-sent events stream (Live). The read timeout is longer than the server's 25-second
     * ping, so a quiet but healthy stream is kept and a dead one is noticed.
     */
    fun openStream(path: String): HttpURLConnection {
        val c = URL(base + "/api" + path).openConnection() as HttpURLConnection
        c.connectTimeout = 15000
        c.readTimeout = 60000
        c.instanceFollowRedirects = false
        c.setRequestProperty("Accept", "text/event-stream")
        c.setRequestProperty("X-Requested-With", "qp")
        c.setRequestProperty("User-Agent", "BrightolioAndroid/" + BuildConfig.VERSION_NAME)
        token?.let { c.setRequestProperty("Cookie", "$COOKIE=$it") }
        val status = try { c.responseCode } catch (e: IOException) { c.disconnect(); throw e }
        if (status >= 400) { c.disconnect(); throw ApiException("Live prices are not available ($status)", status) }
        return c
    }

    suspend fun obj(path: String): JSONObject = call("GET", path) as? JSONObject ?: JSONObject()
    suspend fun arr(path: String): JSONArray = call("GET", path) as? JSONArray ?: JSONArray()
    suspend fun post(path: String, body: JSONObject = JSONObject()): JSONObject = call("POST", path, body) as? JSONObject ?: JSONObject()
}

/** AES-GCM with a key that never leaves the phone's Keystore. */
class TokenStore(ctx: Context) {
    private val prefs = ctx.getSharedPreferences("auth", Context.MODE_PRIVATE)
    private val alias = "brightolio-session"

    private fun key(): SecretKey {
        val ks = KeyStore.getInstance("AndroidKeyStore")
        ks.load(null)
        val existing = ks.getKey(alias, null) as? SecretKey
        if (existing != null) return existing
        val g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        g.init(
            KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        )
        return g.generateKey()
    }

    fun save(v: String) {
        try {
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.ENCRYPT_MODE, key())
            val out = c.iv + c.doFinal(v.toByteArray())
            prefs.edit().putString("t", Base64.encodeToString(out, Base64.NO_WRAP)).apply()
        } catch (e: Exception) {
            prefs.edit().remove("t").apply()
        }
    }

    fun load(): String? {
        val s = prefs.getString("t", null) ?: return null
        return try {
            val b = Base64.decode(s, Base64.NO_WRAP)
            val c = Cipher.getInstance("AES/GCM/NoPadding")
            c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, b, 0, 12))
            String(c.doFinal(b, 12, b.size - 12))
        } catch (e: Exception) {
            null
        }
    }

    fun clear() {
        prefs.edit().remove("t").apply()
    }
}

object Fmt {
    private val usd: NumberFormat = NumberFormat.getCurrencyInstance(Locale.US)
    fun money(v: Double?): String = if (v == null || v.isNaN()) "-" else usd.format(v)
    fun signed(v: Double?): String = if (v == null || v.isNaN()) "-" else (if (v >= 0) "+" else "-") + usd.format(Math.abs(v))
    fun pct(v: Double?): String = if (v == null || v.isNaN() || v.isInfinite()) "" else String.format(Locale.US, "%+.2f%%", v)
    fun qty(v: Double?): String = if (v == null || v.isNaN()) "-" else if (v == Math.floor(v)) v.toLong().toString() else String.format(Locale.US, "%.4f", v).trimEnd('0').trimEnd('.')

    /** A price: two decimals, four under one dollar (crypto and penny stocks). */
    fun price(v: Double?): String = when {
        v == null || v.isNaN() -> "-"
        Math.abs(v) < 1 && v != 0.0 -> "$" + String.format(Locale.US, "%.4f", v)
        else -> usd.format(v)
    }

    /** 1.2K, 3.4M, 5.6B, 7.8T: volume and market value. */
    fun compact(v: Double?): String {
        if (v == null || v.isNaN()) return "-"
        val a = Math.abs(v)
        return when {
            a >= 1e12 -> String.format(Locale.US, "%.2fT", v / 1e12)
            a >= 1e9 -> String.format(Locale.US, "%.2fB", v / 1e9)
            a >= 1e6 -> String.format(Locale.US, "%.2fM", v / 1e6)
            a >= 1e3 -> String.format(Locale.US, "%.1fK", v / 1e3)
            else -> String.format(Locale.US, "%.0f", v)
        }
    }

    /** "5m ago", "3h ago", "2d ago" from an ISO time or epoch milliseconds; "" when unknown. */
    fun ago(whenMs: Long?, now: Long = System.currentTimeMillis()): String {
        if (whenMs == null || whenMs <= 0) return ""
        val s = Math.max(0, (now - whenMs) / 1000)
        return when {
            s < 60 -> "just now"
            s < 3600 -> "${s / 60}m ago"
            s < 86400 -> "${s / 3600}h ago"
            s < 86400 * 30 -> "${s / 86400}d ago"
            else -> "${s / (86400 * 30)}mo ago"
        }
    }
}

fun JSONObject.num(k: String): Double? = if (has(k) && !isNull(k)) optDouble(k).takeUnless { it.isNaN() } else null
fun JSONArray.objects(): List<JSONObject> = (0 until length()).mapNotNull { optJSONObject(it) }
