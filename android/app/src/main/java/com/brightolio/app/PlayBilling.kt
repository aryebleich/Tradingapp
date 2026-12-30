package com.brightolio.app

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.android.billingclient.api.queryProductDetails
import com.android.billingclient.api.queryPurchasesAsync
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import org.json.JSONObject
import kotlin.coroutines.resume

/**
 * Plans paid through Google Play (OWN-23: the owner chose Google Play Billing for the Play Store app). The server
 * says whether it is on and which Play products stand for which plan (GET /api/billing/play/config); it checks every
 * purchase with Google before a plan changes (POST /api/billing/play/verify), so the app never grants a plan itself.
 * Until the server answers on: true, the app's Plans & billing opens the website, as before.
 */
object PlayPlans {
    data class Product(val id: String, val plan: String, val interval: String, val name: String)
    data class Config(val on: Boolean, val products: List<Product>, val account: String, val note: String)
    fun parse(o: JSONObject?): Config {
        if (o == null) return Config(false, emptyList(), "", "")
        val list = o.optJSONArray("products")?.objects().orEmpty().mapNotNull {
            val id = it.optString("id").trim(); if (id.isEmpty() || !Regex("^[a-z0-9][a-z0-9._]{0,98}$").matches(id)) null
            else Product(id, it.optString("plan").ifBlank { "pro" }, if (it.optString("interval") == "year") "year" else "month", it.optString("name").ifBlank { it.optString("plan").replaceFirstChar { c -> c.uppercase() } })
        }
        return Config(o.optBoolean("on") && list.isNotEmpty(), list, o.optString("account"), o.optString("note"))
    }
    /** The server's config, or off when it has none yet (404) or can't be reached. */
    suspend fun config(): Config = try { parse(Api.obj("/billing/play/config")) } catch (_: Exception) { parse(null) }
    fun verifyBody(p: Purchase) = JSONObject().put("productId", p.products.firstOrNull().orEmpty()).put("purchaseToken", p.purchaseToken).put("orderId", p.orderId ?: JSONObject.NULL)
    /** Google Play's own page for the member's subscriptions: where a plan bought here is cancelled or changed. */
    fun manageUri(productId: String?, pkg: String): Uri = Uri.parse("https://play.google.com/store/account/subscriptions" + (if (productId != null) "?sku=$productId&package=$pkg" else ""))
    /** Google's price for an offer in words: "Free for 7 days, then $9.99 a month". */
    fun priceText(phases: List<Triple<Long, String, String>>, interval: String): String {
        if (phases.isEmpty()) return ""
        val per = { p: String -> when { p.endsWith("Y") -> "a year"; p.endsWith("M") && p != "P1M" -> "every ${p.drop(1).dropLast(1)} months"; p.endsWith("W") -> "for ${p.drop(1).dropLast(1)} weeks"; else -> if (interval == "year") "a year" else "a month" } }
        val last = phases.last()
        val head = phases.dropLast(1).joinToString(", then ") { (micros, price, period) -> if (micros == 0L) "Free for " + span(period) else "$price for " + span(period) }
        return (if (head.isNotEmpty()) "$head, then " else "") + "${last.second} ${per(last.third)}"
    }
    fun span(p: String): String { val n = p.drop(1).dropLast(1).toIntOrNull() ?: 1; val u = when (p.lastOrNull()) { 'D' -> "day"; 'W' -> "week"; 'M' -> "month"; else -> "year" }; return "$n $u" + if (n == 1) "" else "s" }
}

/** One connection to Google Play for the Plans screen. Purchases go to the server to be checked. */
class PlayBilling(ctx: Context, private val onPurchases: (BillingResult, List<Purchase>?) -> Unit) {
    val client: BillingClient = BillingClient.newBuilder(ctx)
        .setListener { r, p -> onPurchases(r, p) }
        .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
        .enableAutoServiceReconnection()
        .build()
    suspend fun connect(): Boolean = if (client.isReady) true else suspendCancellableCoroutine { c ->
        client.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(r: BillingResult) { if (c.isActive) c.resume(r.responseCode == BillingClient.BillingResponseCode.OK) }
            override fun onBillingServiceDisconnected() {}
        })
    }
    suspend fun details(ids: List<String>): List<ProductDetails> {
        if (ids.isEmpty() || !connect()) return emptyList()
        val q = QueryProductDetailsParams.newBuilder().setProductList(ids.map { QueryProductDetailsParams.Product.newBuilder().setProductId(it).setProductType(BillingClient.ProductType.SUBS).build() }).build()
        return client.queryProductDetails(q).productDetailsList.orEmpty()
    }
    suspend fun owned(): List<Purchase> {
        if (!connect()) return emptyList()
        return client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build()).purchasesList
    }
    fun buy(activity: Activity, d: ProductDetails, offerToken: String, account: String): BillingResult {
        val p = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(d).setOfferToken(offerToken).build()
        val b = BillingFlowParams.newBuilder().setProductDetailsParamsList(listOf(p))
        if (account.isNotBlank()) b.setObfuscatedAccountId(account.take(64))
        return client.launchBillingFlow(activity, b.build())
    }
    fun end() { client.endConnection() }
}

/** Sends a purchase to the server, which checks it with Google, acknowledges it and changes the plan. */
private suspend fun verify(p: Purchase): JSONObject? = if (p.purchaseState != Purchase.PurchaseState.PURCHASED) null else Api.post("/billing/play/verify", PlayPlans.verifyBody(p))

@Composable
fun PlansScreen() {
    val app = LocalApp.current
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val open = web()
    var msg by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val cfg = rememberLoaded("play-config") { PlayPlans.config() }
    val billing = remember {
        PlayBilling(ctx.applicationContext) { r, list ->
            when (r.responseCode) {
                BillingClient.BillingResponseCode.OK -> scope.launch {
                    for (p in list.orEmpty()) try {
                        if (p.purchaseState == Purchase.PurchaseState.PENDING) msg = "Google Play is waiting for the payment. Your plan changes once it goes through."
                        else verify(p)?.let { msg = "Thank you. Your plan is ${it.optString("plan").ifBlank { "on" }}."; runCatching { app.user = Api.obj("/auth/me").optJSONObject("user") ?: app.user } }
                    } catch (e: Exception) { msg = "Google Play took the payment, but we couldn't confirm it yet: ${e.message}. It is checked again the next time you open Plans." }
                    busy = false
                }
                BillingClient.BillingResponseCode.USER_CANCELED -> { msg = "Nothing was bought."; busy = false }
                else -> { msg = "Google Play couldn't finish: ${r.debugMessage.ifBlank { "code ${r.responseCode}" }}. Nothing was charged."; busy = false }
            }
        }
    }
    DisposableEffect(Unit) { onDispose { billing.end() } }
    val c = cfg.data
    val products = rememberLoaded("play-products", c?.on) { if (c?.on == true) billing.details(c.products.map { it.id }) else emptyList() }
    // A purchase that wasn't confirmed (the app closed, no signal) is sent again.
    LaunchedEffect(c?.on) { if (c?.on == true) runCatching { for (p in billing.owned()) if (!p.isAcknowledged) verify(p) } }
    val plan = app.user.optString("plan").ifBlank { "free" }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Plans") { app.back() }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(horizontal = 20.dp)) {
            Text("Your plan: ${plan.replaceFirstChar { it.uppercase() }}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(vertical = 8.dp))
            when {
                c == null -> SkeletonRows(3)
                !c.on -> {
                    Text("Plans are bought and managed on the website for now.", color = Pal.muted)
                    GradientButton("Open plans & billing", Modifier.padding(vertical = 10.dp).fillMaxWidth()) { open("/app#/funding") }
                }
                else -> {
                    val d = products.data
                    if (d == null && products.error == null) SkeletonRows(3)
                    else if (d.isNullOrEmpty()) Text("Google Play has no plans to show right now. Try again later, or use the website.", color = Pal.muted)
                    else for (pd in d) {
                        val prod = c.products.firstOrNull { it.id == pd.productId } ?: continue
                        val offer = pd.subscriptionOfferDetails?.maxByOrNull { o -> o.pricingPhases.pricingPhaseList.size } ?: continue
                        val phases = offer.pricingPhases.pricingPhaseList.map { Triple(it.priceAmountMicros, it.formattedPrice, it.billingPeriod) }
                        Glass(Modifier.padding(vertical = 6.dp).fillMaxWidth()) {
                            Text(prod.name, style = MaterialTheme.typography.titleMedium)
                            Text(PlayPlans.priceText(phases, prod.interval), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(vertical = 4.dp))
                            Text("Paid through Google Play. Renews until you cancel; cancel anytime in Google Play.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                            val mine = plan == prod.plan
                            Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (mine) SoftButton("Manage in Google Play", Modifier.weight(1f)) { ctx.startActivity(Intent(Intent.ACTION_VIEW, PlayPlans.manageUri(prod.id, ctx.packageName))) }
                                else GradientButton("Choose ${prod.name}", Modifier.weight(1f), busy = busy) {
                                    val a = ctx.findActivity() ?: return@GradientButton
                                    busy = true; msg = null
                                    val r = billing.buy(a, pd, offer.offerToken, c.account)
                                    if (r.responseCode != BillingClient.BillingResponseCode.OK) { busy = false; msg = "Google Play couldn't open: ${r.debugMessage.ifBlank { "code ${r.responseCode}" }}" }
                                }
                            }
                        }
                    }
                    if (c.note.isNotBlank()) Text(c.note, style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(vertical = 6.dp))
                    SoftButton("All my Google Play subscriptions", Modifier.padding(vertical = 8.dp).fillMaxWidth(), tint = Pal.muted) { ctx.startActivity(Intent(Intent.ACTION_VIEW, PlayPlans.manageUri(null, ctx.packageName))) }
                }
            }
            msg?.let { Banner(it, MaterialTheme.colorScheme.primary, Modifier.padding(vertical = 8.dp)) }
            if (c?.on == true) {
                Text("Deposits, the practice account and fees stay on the website's Plans & billing.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(vertical = 8.dp))
                SoftButton("Open the website's billing page", Modifier.fillMaxWidth(), tint = Pal.muted) { open("/app#/funding") }
            }
            Spacer(Modifier.height(24.dp))
        }
    }
}
