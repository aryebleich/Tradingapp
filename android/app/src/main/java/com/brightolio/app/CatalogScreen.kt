package com.brightolio.app

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONObject

/**
 * Every page of the website, in the app (MOBILE-28): the website's menu (CORE, NAV and HUBS in
 * public/app.js), grouped the same way. A page the app draws itself opens natively; any other opens the
 * website's page inside the app, signed in. Sections the owner switched off (Admin → Sections, sent as
 * user.hide) are left out, as on the website. test/androidapp.test.js fails when the website's menu
 * gains a page this list does not have.
 */
object Catalog {
    data class P(val key: String, val title: String) {
        val path: String get() = "/app#/$key"
        /** True when the app draws this page itself (a tab, a sheet or a native screen). */
        val native: Boolean get() = Links.target(path) !is Links.Target.Open || (Links.target(path) as Links.Target.Open).screen !is Screen.Web
    }
    data class G(val title: String, val pages: List<P>)

    val GROUPS = listOf(
        G("Main", listOf(
            P("dashboard", "Home"),
            P("start", "Get started"),
            P("earn", "How to earn"),
            P("trade", "Trade"),
            P("positions", "Positions"),
            P("aimanager", "AI Portfolio Manager"),
            P("orders", "Orders"),
            P("watchlists", "Watchlists"),
            P("markets", "Market overview"),
            P("funding", "Plans & billing"),
        )),
        G("Research", listOf(
            P("analyze", "Stock & fund analyzer"),
            P("earnings", "Earnings vs expectations"),
            P("compare", "Compare stocks"),
            P("research", "Plain-language research"),
            P("news", "News & sentiment"),
            P("intel", "Market intelligence"),
            P("regime", "Market regime"),
            P("institutions", "Institutional portfolios"),
            P("insiders", "Insider trades"),
            P("congress", "Congressional trades"),
            P("categories", "Companies by category"),
            P("rates", "Rates vs stocks"),
            P("scanner", "Scanner"),
            P("leaders", "New leaders"),
            P("valuescan", "Growth at a price"),
            P("divscan", "Dividends"),
            P("momentum", "Momentum ranking"),
            P("ai", "AI assistant"),
            P("aitools", "AI tools"),
            P("calendar", "Calendar & events"),
        )),
        G("Trade tools", listOf(
            P("daytrader", "Day trading hub"),
            P("active", "Active trading desk"),
            P("chart", "Chart"),
            P("workspace", "Workspace (several charts)"),
            P("marketreplay", "Market replay"),
            P("options", "Options desk"),
            P("optionslab", "Options lab"),
            P("short", "Short selling"),
            P("tradetools", "Planning tools"),
            P("text", "Text commands"),
            P("hotline", "Phone hotline"),
        )),
        G("Invest", listOf(
            P("wealth", "Investing toolkit"),
            P("sp500", "S&P 500 plan"),
            P("lowcost", "Low-cost index & mutual funds"),
            P("passive", "Passive investing"),
            P("dividends", "Dividends & income"),
            P("divreceived", "Dividends received"),
            P("portfolios", "Portfolios"),
            P("robo", "Automated portfolios"),
            P("aifunds", "AI long/short portfolios"),
            P("rules", "Rules across accounts"),
            P("invest", "Futures, funds & savings"),
            P("alpaca-tools", "Bonds, rates & crypto"),
            P("tokenized", "Tokenized securities"),
            P("values", "Values investing"),
            P("spend", "Invest as you spend"),
        )),
        G("Automate", listOf(
            P("strategies", "Strategy library"),
            P("playbooks", "Playbooks"),
            P("backtest", "Backtest"),
            P("breakout", "Momentum breakout"),
            P("levorb", "Leveraged ETF breakout"),
            P("highdiv", "High dividend"),
            P("levtrio", "Leveraged ETF trio"),
            P("bots", "My bots"),
            P("aibots", "AI bots"),
            P("agents", "Forecasts & AI agents"),
            P("intraday", "AI intraday"),
            P("signals", "Alerts to trades"),
            P("aisignals", "AI signals"),
            P("fleet", "Signal fleet"),
            P("newspicks", "AI morning picks"),
            P("schedule", "Scheduled trades"),
            P("pairs", "Pairs trading"),
            P("statarb", "Statistical arbitrage"),
            P("livepairs", "Live ratio"),
            P("ofi", "Order flow (OFI) lab"),
            P("marketplace", "Overview"),
            P("traders", "Top traders"),
            P("aimarket", "AI strategy marketplace"),
            P("sharedstrategies", "Strategies"),
            P("sharedportfolios", "Portfolios"),
            P("signalchannels", "Signal channels"),
            P("developers", "Developer API"),
            P("agenthub", "Agents & API"),
            P("code", "Code lab"),
            P("quantconnect", "Cloud algorithms"),
            P("alpaca-dev", "Alpaca AI & CLI tools"),
        )),
        G("Track & plan", listOf(
            P("insights", "Insights & journal"),
            P("longterm", "Long-term view"),
            P("execution", "Execution & routing"),
            P("brief", "Weekly brief"),
            P("riskview", "Portfolio & risk"),
            P("risk", "Risk controls"),
            P("margin", "Margin center"),
            P("diversify", "Diversification"),
            P("tax", "Taxes"),
            P("taxpilot", "Tax autopilot"),
            P("money", "Net Worth"),
            P("private", "Private markets"),
            P("currencies", "Currencies"),
            P("retirement", "Retirement & IRAs"),
        )),
        G("Account & help", listOf(
            P("accounts", "All accounts"),
            P("account", "Alpaca account"),
            P("brokers", "My brokers"),
            P("allbrokers", "Every broker"),
            P("brightcash", "Bright Cash"),
            P("debitcard", "Test card"),
            P("referrals", "Invite & earn"),
            P("learn", "Learning center"),
            P("security", "Security & help"),
            P("protection", "Investor protection"),
            P("android", "Android app"),
            P("inbox", "Inbox"),
            P("settings", "Settings"),
        )),
    )

    val ALL: List<P> get() = GROUPS.flatMap { it.pages }

    /** The detail pages that follow the page they open from (public/sections.js PART_OF). */
    private val PART_OF = mapOf("optionschain" to "options", "assist" to "account", "open-account" to "account")

    /** The pages switched off for this member, from /auth/me's user.hide. */
    fun hidden(user: JSONObject?): Set<String> = user?.optJSONArray("hide")?.let { a -> (0 until a.length()).map { a.optString(it) }.filter { it.isNotBlank() }.toSet() } ?: emptySet()

    fun isOff(hide: Set<String>, key: String) = hide.isNotEmpty() && (PART_OF[key] ?: key) in hide

    /** The groups with only the pages that are on and match the search words. */
    fun visible(hide: Set<String>, query: String = ""): List<G> {
        val words = query.lowercase().split(' ').filter { it.isNotBlank() }
        return GROUPS.map { g -> G(g.title, g.pages.filter { p -> !isOff(hide, p.key) && words.all { w -> p.title.lowercase().contains(w) || p.key.contains(w) || g.title.lowercase().contains(w) } }) }
            .filter { it.pages.isNotEmpty() }
    }
}

/** "Everything on Brightolio": every page of the website, searchable; native ones open the app's own screen. */
@Composable
fun CatalogScreen() {
    val app = LocalApp.current
    var q by rememberSaveable { mutableStateOf("") }
    val hide = remember(app.user) { Catalog.hidden(app.user) }
    val groups = remember(hide, q) { Catalog.visible(hide, q) }
    val all = remember(hide) { Catalog.visible(hide).flatMap { it.pages } }
    val nativeCount = remember(all) { all.count { it.native } }
    Column(Modifier.fillMaxSize().imePadding()) {
        BackHeader("Everything on Brightolio") { app.back() }
        OutlinedTextField(
            q, { q = it.take(40) }, singleLine = true, shape = RoundedCornerShape(16.dp), colors = fieldColors(),
            placeholder = { Text("Find a feature") }, leadingIcon = { Icon(Icons.Outlined.Search, null) },
            trailingIcon = { if (q.isNotEmpty()) IconButton(onClick = { q = "" }) { Icon(Icons.Filled.Close, "Clear") } },
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp),
        )
        Text(
            "${all.size} pages, the same as the website's menu. $nativeCount open on the app's own screens; the rest open the website's page right here in the app, signed in.",
            style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 10.dp),
        )
        if (groups.isEmpty()) Empty(Icons.Outlined.SearchOff, "Nothing matches \"$q\"", "Try another word, such as options, taxes or bots.")
        else LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            for (g in groups) {
                item(key = "g-" + g.title) { SectionTitle(g.title, Modifier.padding(top = 16.dp, bottom = 6.dp)) }
                items(g.pages, key = { g.title + "/" + it.key }) { p ->
                    ListRow(p.title, if (p.native) "In the app" else "Website page in the app", onClick = { Links.route(app, p.path) }) {
                        if (p.native) Tag("App", MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }
    }
}
