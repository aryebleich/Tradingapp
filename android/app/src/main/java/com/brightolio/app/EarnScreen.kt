package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/**
 * How investing can earn money (MOBILE-37 part 3; the website's #/earn, UX-01): the honest ways money is made
 * with investments, what can go wrong with each, and where to try it on the practice account. No promised
 * returns and no return figures. The wording is the website's (public/pages/earn.js WAYS); a server test
 * (test/android-catalog.test.js) fails when the two differ.
 */
object Earn {
    data class Way(val id: String, val title: String, val how: String, val risk: String, val tryIt: List<Pair<String, String>>)

    val WAYS = listOf(
        Way("growth", "Company growth (the share price rises)",
            "You own a small part of a company. When it earns more over the years, investors usually pay more for its shares.",
            "Prices fall too, sometimes for years, and a single company can fail. Holding many companies spreads that risk.",
            listOf("categories" to "Browse companies by category", "analyze" to "Read a company's overview")),
        Way("index", "Owning the whole market (index funds)",
            "An index fund holds hundreds of companies at once, for a small yearly fee. You get roughly what the market does, not what one company does.",
            "When the whole market falls, the fund falls with it. It is a long-term choice.",
            listOf("sp500" to "The S&P 500 plan", "diversify" to "Check how spread out you are")),
        Way("dividends", "Dividends (a share of the profits, paid in cash)",
            "Many established companies pay part of their profit to shareholders every quarter. You can take the cash or reinvest it.",
            "A company can cut or stop its dividend, and a very high yield is often a warning sign.",
            listOf("dividends" to "Dividend stocks and safety scores")),
        Way("interest", "Interest (lending your money)",
            "Bonds and Treasury bills pay interest for lending to a government or a company. Short-term ones change little in price.",
            "Rising rates lower the price of long-term bonds, and inflation can eat the interest.",
            listOf("rates" to "Rates and what they do to stocks")),
        Way("time", "Time and steady investing",
            "Investing a set amount every month (dollar-cost averaging) and reinvesting what it earns lets gains build on gains over many years.",
            "It doesn't prevent losses, and money you need soon shouldn't be in stocks.",
            listOf("wealth" to "Long-term plans", "sp500" to "A monthly index plan")),
        Way("trading", "Trading (buying and selling more often)",
            "Strategies try to profit from shorter moves. You can test a rule on years of history before using it.",
            "Most short-term traders lose money after costs. Test on paper first, and remember a backtest is not a forecast.",
            listOf("strategies" to "Ready-made strategies", "backtest" to "Test a rule on history")),
    )

    const val INTRO = "The honest ways money is made with investments, what can go wrong with each, and where to try it. Start on the practice account: it uses pretend money, so nothing here costs you anything."
    val BEFORE = listOf(
        "Try each idea on the practice account first; every strategy and AI tool works there on any plan.",
        "Keep money you need in the next few years out of stocks.",
        "Spread it out: many companies, more than one kind of investment.",
        "Know the costs: fund fees, trading costs and taxes all come out of what you earn.",
    )
    const val FINE = "Education, not advice. Investing involves risk, including the loss of what you put in. Past results don't predict future ones, and nothing here promises a return."
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun EarnScreen() {
    val app = LocalApp.current
    val open = web()
    Column(Modifier.fillMaxSize()) {
        BackHeader("How to earn") { app.back() }
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding()) {
            item {
                Column(Modifier.padding(horizontal = 20.dp, vertical = 4.dp)) {
                    Text("How investing can earn money", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(6.dp))
                    Text(Earn.INTRO, style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
                }
            }
            itemsIndexed(Earn.WAYS, key = { _, w -> w.id }) { i, w ->
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(28.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.16f)), contentAlignment = Alignment.Center) {
                            Text("${i + 1}", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                        }
                        Spacer(Modifier.width(12.dp))
                        Text(w.title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                    }
                    Spacer(Modifier.height(10.dp))
                    Text(w.how, style = MaterialTheme.typography.bodyMedium)
                    Spacer(Modifier.height(8.dp))
                    Text("What can go wrong: ${w.risk}", style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
                    Spacer(Modifier.height(12.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for ((route, label) in w.tryIt) Text(
                            "$label →", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.clip(RoundedCornerShape(50)).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.10f))
                                .pressable(label = label) { open("/app#/$route") }.padding(horizontal = 12.dp, vertical = 8.dp),
                        )
                    }
                }
            }
            item {
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()) {
                    Text("Before real money", style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(8.dp))
                    for (b in Earn.BEFORE) Text("•  $b", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 3.dp))
                    Spacer(Modifier.height(10.dp))
                    Text(Earn.FINE, style = MaterialTheme.typography.bodySmall, color = Pal.faint)
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}
