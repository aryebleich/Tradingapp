package com.brightolio.app

import org.json.JSONObject

/**
 * The order types the ticket offers, and the body it sends to POST /api/orders (server.js and
 * src/trading/brokers.js advancedOf: the server checks everything again).
 * Practice account: market, limit, stop, stop limit. Alpaca: all of them, and brackets.
 * Other brokers: market and limit.
 */
object OrderForm {
    val ALL = listOf("market", "limit", "stop", "stop_limit", "trailing_stop")

    fun typesFor(account: String): List<String> = when {
        account == "paper" -> ALL.take(4)
        account.startsWith("alpaca") -> ALL
        else -> ALL.take(2)
    }
    /** Alpaca takes brackets both ways; the practice account takes them on buys (BRKT-01). */
    fun bracketFor(account: String, side: String = "buy") = account.startsWith("alpaca") || (account == "paper" && side == "buy")

    fun label(type: String) = when (type) {
        "market" -> "Market"; "limit" -> "Limit"; "stop" -> "Stop"; "stop_limit" -> "Stop limit"; "trailing_stop" -> "Trailing stop"; else -> type
    }
    fun explain(type: String, side: String) = when (type) {
        "market" -> "Market: ${if (side == "buy") "buys" else "sells"} right away at the current price."
        "limit" -> "Limit: only at your price or better. It may not fill."
        "stop" -> "Stop: when the price reaches your stop, it becomes a market order. Often used to limit a loss."
        "stop_limit" -> "Stop limit: when the price reaches your stop, it becomes a limit order at your limit price. It may not fill."
        "trailing_stop" -> "Trailing stop: the stop follows the price by your percent and triggers if the price turns back by that much."
        else -> ""
    }
    fun needsLimit(type: String) = type == "limit" || type == "stop_limit"
    fun needsStop(type: String) = type == "stop" || type == "stop_limit"

    /** Why the order can't be sent yet, or null when it can. */
    fun problem(type: String, side: String, byDollars: Boolean, amount: Double, limit: Double?, stop: Double?, trail: Double?, bracket: Boolean, tp: Double?, sl: Double?): String? {
        if (!(amount > 0)) return if (byDollars) "Enter an amount" else "Enter the number of shares"
        if (type != "market" && byDollars) return "${label(type)} orders take a number of shares"
        if (needsLimit(type) && !((limit ?: 0.0) > 0)) return "Enter the limit price"
        if (needsStop(type) && !((stop ?: 0.0) > 0)) return "Enter the stop price"
        if (type == "trailing_stop" && !((trail ?: 0.0) > 0 && trail!! < 50)) return "Enter a trail between 0 and 50%"
        if (bracket) {
            if (type != "market" && type != "limit") return "A bracket starts with a market or limit order"
            if (amount % 1.0 != 0.0) return "Brackets need whole shares"
            val t = tp ?: 0.0; val s = sl ?: 0.0
            if (!(t > 0 && s > 0)) return "Enter the take-profit and stop-loss prices"
            if (side == "buy" && t <= s) return "For a buy, take-profit must be above stop-loss"
            if (side == "sell" && t >= s) return "For a sell, take-profit must be below stop-loss"
        }
        return null
    }

    fun body(account: String, symbol: String, side: String, type: String, byDollars: Boolean, amount: Double, limit: Double?, stop: Double?, trail: Double?, gtc: Boolean, bracket: Boolean, tp: Double?, sl: Double?): JSONObject {
        val b = JSONObject().put("account", account).put("symbol", symbol).put("side", side).put("type", type)
        if (byDollars) b.put("notional", amount) else b.put("qty", amount)
        if (needsLimit(type)) b.put("limit_price", limit)
        if (needsStop(type)) b.put("stop_price", stop)
        if (type == "trailing_stop") b.put("trail_percent", trail)
        if (type != "market") b.put("time_in_force", if (gtc) "gtc" else "day")
        if (bracket) {
            b.put("order_class", "bracket").put("take_profit", JSONObject().put("limit_price", tp)).put("stop_loss", JSONObject().put("stop_price", sl))
            if (type == "market") b.put("time_in_force", if (gtc) "gtc" else "day")
        }
        return b
    }

    /** "Stop at $95.00, limit $94.50 · until cancelled" for the review step and the order list. */
    fun summary(type: String, limit: Double?, stop: Double?, trail: Double?, gtc: Boolean): String {
        val p = when (type) {
            "market" -> "Market, at the current price"
            "limit" -> "Limit at ${Fmt.price(limit)}"
            "stop" -> "Stop at ${Fmt.price(stop)}"
            "stop_limit" -> "Stop at ${Fmt.price(stop)}, limit ${Fmt.price(limit)}"
            "trailing_stop" -> "Trailing stop, ${trail?.let { Fmt.qty(it) } ?: "-"}% behind the price"
            else -> type
        }
        return if (type == "market") p else "$p · ${if (gtc) "until cancelled" else "today only"}"
    }
}

/** Saved bracket templates (GET/PUT /api/brackets), with the same math as public/bracket-core.js. */
object Brackets {
    data class Template(val name: String, val stopPct: Double, val targetPct: Double, val riskPct: Double)
    data class Plan(val stop: Double, val target: Double, val qty: Int?, val capped: Boolean)
    data class Outcome(val loss: Double, val gain: Double, val rr: Double)

    fun parse(o: JSONObject): Pair<List<Template>, Boolean> = (o.optJSONArray("templates")?.objects().orEmpty().map {
        Template(it.optString("name"), it.optDouble("stopPct", 0.0), it.optDouble("targetPct", 0.0), it.optDouble("riskPct", 0.0))
    }.filter { it.name.isNotBlank() && it.stopPct > 0 && it.targetPct > 0 }) to o.optBoolean("examples")

    /** Prices as an exchange takes them: cents, or four decimals under a dollar. */
    fun tick(p: Double) = if (p < 1) Math.round(p * 1e4) / 1e4 else Math.round(p * 100) / 100.0

    /** A template filled in at an entry price. Shares: the risk % of the account over the distance to the stop, never more than the money there is. */
    fun planOf(t: Template, entry: Double?, side: String, equity: Double, money: Double): Plan? {
        if (entry == null || entry <= 0) return null
        val s = if (side == "sell") -1 else 1
        val stop = tick(entry * (1 - s * t.stopPct / 100)); val target = tick(entry * (1 + s * t.targetPct / 100)); val per = Math.abs(entry - stop)
        if (stop <= 0 || target <= 0 || per <= 0) return null
        var qty: Int? = null; var capped = false
        if (t.riskPct > 0 && equity > 0) {
            qty = Math.floor(equity * t.riskPct / 100 / per + 1e-9).toInt()
            val most = Math.floor(money / entry + 1e-9).toInt()
            if (qty > most) { qty = maxOf(0, most); capped = true }
        }
        return Plan(stop, target, qty, capped)
    }

    /** What the bracket would lose at the stop and make at the target, before costs. */
    fun outcome(entry: Double?, stop: Double?, target: Double?, qty: Double, side: String): Outcome? {
        if (entry == null || stop == null || target == null) return null
        val s = if (side == "sell") -1 else 1
        val risk = (entry - stop) * s; val reward = (target - entry) * s
        return if (risk > 0 && reward > 0 && qty > 0) Outcome(risk * qty, reward * qty, reward / risk) else null
    }

    fun describe(t: Template) = "Stop ${Fmt.qty(t.stopPct)}% · target ${Fmt.qty(t.targetPct)}%" + if (t.riskPct > 0) " · risk ${Fmt.qty(t.riskPct)}% of the account" else ""
}

/** A warning on the ticket when the company reports earnings soon (from GET /api/stock/:symbol/card nextEarnings). */
object EarningsSoon {
    const val DAYS = 7

    /** The warning, or null: none for crypto, past dates, or reports more than [DAYS] days away. */
    fun warning(symbol: String, next: JSONObject?, side: String, bracket: Boolean, stopType: Boolean, today: java.time.LocalDate = java.time.LocalDate.now(java.time.ZoneId.of("America/New_York"))): String? {
        if (symbol.contains('/') || next == null) return null
        val date = runCatching { java.time.LocalDate.parse(next.optString("date").take(10)) }.getOrNull() ?: return null
        val days = java.time.temporal.ChronoUnit.DAYS.between(today, date)
        if (days < 0 || days > DAYS) return null
        val estimated = next.optBoolean("estimated")
        val pretty = date.format(java.time.format.DateTimeFormatter.ofPattern("EEE MMM d", java.util.Locale.US))
        val whenText = when (days) { 0L -> "today"; 1L -> "tomorrow"; else -> "in $days days" }
        val head = if (estimated) "$symbol is expected to report earnings around $pretty ($whenText, an estimate)." else "$symbol reports earnings on $pretty ($whenText)."
        val tail = when {
            bracket || stopType -> " The price can gap past a stop overnight, so a stop can fill well past its price."
            side == "buy" -> " Prices often jump or drop sharply after a report."
            else -> " Prices often jump or drop sharply after a report, either way."
        }
        return head + tail
    }
}