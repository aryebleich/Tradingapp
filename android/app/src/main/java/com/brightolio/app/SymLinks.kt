package com.brightolio.app

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.unit.dp

/**
 * LINK-01 in the app: the next step for the same symbol (the website's public/symlinks.js). A thin row on the chart,
 * options, analyzer and chart-types screens: "KO: Chart, Trade, Option chain, Analyze, Chart types, Orders and
 * positions". The screen itself is left out, and crypto has no options or analyzer.
 */
object SymLinks {
    private val SYM = Regex("^[A-Z0-9][A-Z0-9.\\-]{0,14}(/[A-Z0-9]{2,6})?$")
    private val CONTRACT = Regex("^([A-Z]{1,6})\\d{6}[CP]\\d{8}$")
    /** A symbol that can be linked, or "". An option contract gives its stock. */
    fun clean(v: String?): String { val s = v.orEmpty().trim().uppercase(); CONTRACT.find(s)?.let { return it.groupValues[1] }; return if (SYM.matches(s)) s else "" }
    // [id, label, only for stocks and funds]
    private val STEPS = listOf(Triple("chart", "Chart", false), Triple("trade", "Trade", false), Triple("options", "Option chain", true), Triple("analyze", "Analyze", true), Triple("types", "Chart types", false))
    /** The links for a symbol on a screen: [(id, label)]. */
    fun steps(page: String, sym: String?): List<Pair<String, String>> {
        val s = clean(sym); if (s.isEmpty()) return emptyList()
        val crypto = s.contains('/')
        return STEPS.filter { (id, _, stock) -> id != page && !(stock && crypto) }.map { it.first to it.second } + ("positions" to "Orders and positions")
    }
}

@Composable
fun SymSteps(page: String, symbol: String?, modifier: Modifier = Modifier) {
    val app = LocalApp.current
    val s = SymLinks.clean(symbol)
    val l = SymLinks.steps(page, s); if (l.isEmpty()) return
    Row(modifier.horizontalScroll(rememberScrollState()), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("$s:", style = MaterialTheme.typography.labelLarge, color = Pal.muted)
        for ((id, label) in l) Text(label, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.pressable(label = "$label for $s") {
                when (id) {
                    "chart" -> app.asset(s)
                    "trade" -> app.trade(s)
                    "options" -> app.open(Screen.Options(s))
                    "analyze" -> app.open(Screen.Analyze(s))
                    "types" -> app.open(Screen.ChartTypes(s))
                    else -> { app.stack.clear(); app.tab = Tab.Activity }
                }
            }.padding(vertical = 6.dp))
    }
}
