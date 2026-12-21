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
    fun bracketFor(account: String) = account.startsWith("alpaca")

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
