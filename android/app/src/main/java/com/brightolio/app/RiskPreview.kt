package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import org.json.JSONObject
import java.util.Locale

/** One bar of "What this could lose": a dollar loss and its share of the account. usd null with noLimit means a short's worst case. */
data class LossRow(val name: String, val why: String, val usd: Double?, val pct: Double?, val noLimit: Boolean = false)

/** The risk preview of an order (POST /api/risk/preview, src/trading/riskpreview.js), ready to draw. */
data class RiskView(
    val close: Boolean, val symbol: String, val rows: List<LossRow>, val weightBefore: Double?, val weightAfter: Double?,
    val cashAfter: Double?, val borrowed: Double, val exposureBefore: Double?, val exposureAfter: Double?, val rewardRisk: Double?,
    val fitsPct: Double?, val fitsShares: Int?, val blocked: String?, val notes: List<String>, val warnings: List<String>,
    val ready: Ready? = null,
)

object Risk {
    fun parse(o: JSONObject): RiskView {
        fun amt(k: String) = o.optJSONObject(k)
        val stop = amt("atStop")
        val rows = buildList {
            amt("typicalDay")?.let { add(LossRow("A typical day", "its usual daily move, last 20 days", it.num("usd"), it.num("pct"))) }
            amt("roughDay")?.let { add(LossRow("A rough day", "twice the usual move", it.num("usd"), it.num("pct"))) }
            stop?.let { add(LossRow("At the stop", (if (it.optString("from") == "guard") "your automatic stop-loss, " else "") + Fmt.price(it.num("price")) + "; a gap can lose more", it.num("usd"), it.num("pct"))) }
            val w = amt("worst")
            if (w != null) add(LossRow("Worst case", "the price goes to zero", w.num("usd"), w.num("pct")))
            else add(LossRow("Worst case", "a short sale has no limit", null, null, noLimit = true))
        }
        val rules = o.optJSONObject("rules")
        fun strings(a: org.json.JSONArray?, key: String? = null) = a?.let { arr -> (0 until arr.length()).map { if (key != null) arr.optJSONObject(it)?.optString(key).orEmpty() else arr.optString(it) } }.orEmpty().filter { it.isNotBlank() }
        return RiskView(
            close = o.optString("kind") == "close", symbol = o.optString("symbol"), rows = rows,
            weightBefore = o.optJSONObject("weight")?.num("before"), weightAfter = o.optJSONObject("weight")?.num("after"),
            cashAfter = o.optJSONObject("cash")?.num("after"), borrowed = o.optJSONObject("cash")?.num("borrowed") ?: 0.0,
            exposureBefore = o.optJSONObject("exposure")?.num("before"), exposureAfter = o.optJSONObject("exposure")?.num("after"),
            rewardRisk = o.num("rewardRisk"), fitsPct = o.optJSONObject("fits")?.num("riskPct"), fitsShares = o.optJSONObject("fits")?.num("shares")?.toInt(),
            blocked = rules?.optString("blocked")?.takeIf { it.isNotBlank() && it != "null" },
            notes = strings(rules?.optJSONArray("notes")), warnings = strings(o.optJSONArray("warnings"), "text"),
            ready = Readiness.parse(o.optJSONObject("ready")),
        )
    }

    /** The website's percent style: "<0.1%", one decimal under 10, whole numbers above. */
    fun pct(x: Double?): String = when {
        x == null -> "0%"
        x > 0 && x < 0.1 -> "<0.1%"
        x < 10 -> String.format(Locale.US, "%.1f", x).removeSuffix(".0") + "%"
        else -> "${Math.round(x)}%"
    }

    /** What the server is asked: shares or dollars, the price the order uses, and a stop and target when there are any. */
    fun body(account: String, symbol: String, side: String, byDollars: Boolean, amount: Double, price: Double?, stop: Double?, target: Double?): JSONObject =
        JSONObject().put("account", account).put("symbol", symbol).put("side", side).apply {
            if (byDollars) put("notional", amount) else put("qty", amount)
            price?.takeIf { it > 0 }?.let { put("price", it) }
            stop?.takeIf { it > 0 }?.let { put("stop", it) }
            target?.takeIf { it > 0 }?.let { put("target", it) }
        }
}

/**
 * "What this could lose" inside the order review. It loads on its own and never holds up the swipe to send:
 * if it can't load, it says so and the order still works. A buy without a stop can try one, for the preview only.
 */
@Composable
fun RiskPreview(account: String, symbol: String, side: String, byDollars: Boolean, amount: Double, price: Double?, stop: Double?, target: Double?, modifier: Modifier = Modifier) {
    var tryStop by remember { mutableStateOf("") }
    var view by remember { mutableStateOf<RiskView?>(null) }
    var err by remember { mutableStateOf<String?>(null) }
    val useStop = stop ?: tryStop.toDoubleOrNull()
    LaunchedEffect(account, symbol, side, amount, price, useStop, target) {
        delay(if (tryStop.isBlank()) 0 else 350)
        err = null
        try { view = Risk.parse(Api.post("/risk/preview", Risk.body(account, symbol, side, byDollars, amount, price, useStop, target))) }
        catch (e: Exception) { view = null; err = e.message ?: "unknown error" }
    }
    Glass(modifier.fillMaxWidth(), padding = 16.dp) {
        Text("What this could lose", style = MaterialTheme.typography.titleMedium)
        val v = view
        when {
            err != null -> Text("The risk preview could not load ($err). You can still review and send the order.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 6.dp))
            v == null -> { Skeleton(Modifier.fillMaxWidth().height(64.dp).padding(top = 8.dp)) }
            v.close -> Text("This order makes your ${v.symbol} position smaller, from ${Risk.pct(v.weightBefore)} to ${Risk.pct(v.weightAfter)} of the account. Cash after it fills: ${Fmt.money(v.cashAfter)}.",
                style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(top = 6.dp))
            else -> {
                val top = v.rows.maxOf { it.usd ?: 0.0 }.coerceAtLeast(0.01)
                for (r in v.rows) LossBar(r, top)
                Line("${v.symbol} in the account", "${Risk.pct(v.weightBefore)} → ${Risk.pct(v.weightAfter)}")
                Line("Cash after", Fmt.money(v.cashAfter))
                Line("Borrowed on margin", if (v.borrowed > 0) Fmt.money(v.borrowed) else "None")
                Line("Account exposure", "${Risk.pct(v.exposureBefore)} → ${Risk.pct(v.exposureAfter)}")
                v.rewardRisk?.let { Line("Reward to risk", String.format(Locale.US, "%.2f : 1", it)) }
                if (v.fitsPct != null && v.fitsShares != null) Line("Shares that fit your ${Risk.pct(v.fitsPct)} rule", "${v.fitsShares}")
            }
        }
        v?.blocked?.let { Banner("Your own rules will refuse this order: $it", Pal.down, Modifier.padding(top = 8.dp)) }
        v?.notes?.forEach { Banner(it, Pal.warn, Modifier.padding(top = 8.dp)) }
        v?.warnings?.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall, color = Pal.warn, modifier = Modifier.padding(top = 6.dp)) }
        v?.ready?.let { FirstLiveNote(it) }
        if (side == "buy" && stop == null) Input(tryStop, { tryStop = it }, "Try a stop price (optional)", Modifier.padding(top = 10.dp), number = true, hint = "Only for this preview. It is not sent with the order.")
        Text("Estimates from past prices. Real losses can be larger. Not investment advice.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 8.dp))
    }
}

@Composable
private fun LossBar(r: LossRow, top: Double) {
    val frac = if (r.noLimit) 1f else ((r.usd ?: 0.0) / top).toFloat().coerceIn(0.015f, 1f)
    Row(Modifier.fillMaxWidth().padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(r.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
            Text(r.why, style = MaterialTheme.typography.labelSmall, color = Pal.muted, maxLines = 2)
            Box(Modifier.padding(top = 4.dp).fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(Pal.stroke)) {
                Box(Modifier.fillMaxWidth(frac).fillMaxHeight().clip(RoundedCornerShape(3.dp)).background(if (r.name == "Worst case") Pal.down else Pal.warn))
            }
        }
        Column(Modifier.width(110.dp).padding(start = 12.dp), horizontalAlignment = Alignment.End) {
            Text(if (r.noLimit) "No limit" else "-" + Fmt.money(r.usd), style = MaterialTheme.typography.bodyMedium.merge(Num), fontWeight = FontWeight.SemiBold, textAlign = TextAlign.End)
            if (!r.noLimit) Text("${Risk.pct(r.pct)} of account", style = MaterialTheme.typography.labelSmall, color = Pal.muted)
        }
    }
}

@Composable
private fun Line(label: String, value: String) {
    Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.weight(1f))
        Text(value, style = MaterialTheme.typography.bodyMedium.merge(Num))
    }
}
