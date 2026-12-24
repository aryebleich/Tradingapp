package com.brightolio.app

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/**
 * Get started (MOBILE-30): the website's five-step guide for first-time investors, native. It opens by
 * itself once, on a phone whose practice account holds nothing yet, and stays in Account → Learn.
 *   1 What brings you here   2 Practice money explained   3 A first practice purchase (always the paper account)
 *   4 Keep the account safe   5 Where to go next, matched to the answer in step 1
 */
object Guide {
    data class Goal(val key: String, val title: String, val body: String)
    val GOALS = listOf(
        Goal("learn", "Learn and practice", "I am new to investing and want to try it safely first."),
        Goal("grow", "Grow my money over years", "Invest steadily for the future, without watching the market every day."),
        Goal("trade", "Trade actively", "Buy and sell more often, with charts and order types."),
    )
    data class Pick(val symbol: String, val title: String, val body: String)
    val PICKS = listOf(
        Pick("SPY", "S&P 500 fund", "The 500 biggest US companies in one purchase. A common first investment."),
        Pick("QQQ", "Nasdaq 100 fund", "100 large companies, many of them in technology."),
        Pick("AAPL", "Apple", "One company: the maker of the iPhone."),
        Pick("MSFT", "Microsoft", "One company: Windows, Office and cloud services."),
    )
    val AMOUNTS = listOf(100, 500, 1000)
    const val STEPS = 5

    data class Next(val title: String, val body: String, val path: String)
    fun next(goal: String): List<Next> = when (goal) {
        "grow" -> listOf(
            Next("Build an S&P 500 plan", "How much a monthly amount could grow, and set it to invest automatically.", "/app#/sp500"),
            Next("Dividends", "Income from what you own, and when it pays.", "/app#/dividends"),
            Next("Short lessons", "The basics of stocks, funds and risk, with a short quiz.", "/app#/learn"),
        )
        "trade" -> listOf(
            Next("Trade", "Prices and every order type, with a review before anything is sent.", "/app#/trade"),
            Next("Markets", "Movers, sectors, the scanner and news.", "/app#/markets"),
            Next("Positions", "Live prices on what you hold, and closing part or all of it.", "/app#/positions"),
        )
        else -> listOf(
            Next("Short lessons", "Five-minute lessons: stocks, funds, risk and how orders work.", "/app#/learn"),
            Next("Try a ready-made strategy", "See how a plan works, with practice money.", "/app#/strategies"),
            Next("Watch your practice portfolio", "See how your first purchase moves.", "/app#/positions"),
        )
    }

    /** The practice purchase: always the paper account, a dollar amount, at the market price. */
    fun order(symbol: String, amount: Int): JSONObject =
        JSONObject().put("account", "paper").put("symbol", symbol).put("side", "buy").put("type", "market").put("notional", amount)

    /** The guide opens by itself once, and only while the practice account holds nothing. */
    fun shouldOpen(guided: Boolean, paperPositions: Int): Boolean = !guided && paperPositions == 0
}

/** Lessons from /api/learn: each with its points and a quiz checked on the server. */
object Lessons {
    data class Q(val q: String, val answers: List<String>)
    data class Lesson(val id: String, val title: String, val minutes: Int, val body: List<String>, val quiz: List<Q>, val done: Boolean)

    private fun strings(a: JSONArray?) = if (a == null) emptyList() else (0 until a.length()).map { a.optString(it) }

    fun parse(o: JSONObject): List<Lesson> {
        val a = o.optJSONArray("lessons") ?: JSONArray()
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map { l ->
            val qz = l.optJSONArray("quiz") ?: JSONArray()
            Lesson(l.optString("id"), l.optString("title"), l.optInt("minutes"), strings(l.optJSONArray("body")),
                (0 until qz.length()).mapNotNull { qz.optJSONObject(it) }.map { Q(it.optString("q"), strings(it.optJSONArray("a"))) }, l.optBoolean("done"))
        }
    }

    /** The answers in question order; an unanswered question is -1 (the server marks it wrong). */
    fun answers(picked: Map<Int, Int>, count: Int): JSONObject = JSONObject().put("answers", JSONArray((0 until count).map { picked[it] ?: -1 }))
}

@Composable
fun GuideScreen() {
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    var step by rememberSaveable { mutableStateOf(1) }
    var goal by rememberSaveable { mutableStateOf("learn") }
    var pick by rememberSaveable { mutableStateOf("SPY") }
    var amount by rememberSaveable { mutableStateOf(500) }
    var bought by rememberSaveable { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<String?>(null) }
    var lock by remember { mutableStateOf(app.prefs.appLock) }
    val forward = remember { mutableStateOf(true) }
    fun go(n: Int) { forward.value = n > step; step = n.coerceIn(1, Guide.STEPS) }
    fun finish(path: String? = null) { app.prefs.guided = true; app.back(); path?.let { Links.route(app, it) } }

    Column(Modifier.fillMaxSize().navigationBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(start = 20.dp, end = 8.dp, top = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            StepDots(step, Guide.STEPS, Modifier.weight(1f))
            IconButton(onClick = { finish() }) { Icon(Icons.Filled.Close, "Skip the setup", tint = Pal.muted) }
        }
        AnimatedContent(step, transitionSpec = {
            val d = if (forward.value) 1 else -1
            (slideInHorizontally(tween(280)) { it * d / 3 } + fadeIn(tween(220))) togetherWith (slideOutHorizontally(tween(240)) { -it * d / 3 } + fadeOut(tween(180)))
        }, label = "guide", modifier = Modifier.weight(1f)) { n ->
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 8.dp)) {
                when (n) {
                    1 -> {
                        Title("Welcome to Brightolio", "Setup takes about two minutes. No real money is used.")
                        Text("What brings you here?", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(vertical = 10.dp))
                        Guide.GOALS.forEach { g -> Choice(g.title, g.body, goal == g.key) { goal = g.key } }
                    }
                    2 -> {
                        Title("You have \$100,000 of practice money", "This is a paper account: it works like a real one, with real prices, but the money is not real. You can't lose anything here.")
                        Fact("Buy", "You pay today's price and own a piece of the company.")
                        Fact("Price goes up", "Your piece is worth more. You keep the gain when you sell.")
                        Fact("Price goes down", "Your piece is worth less. Nothing is lost until you sell.")
                        Text("When you're ready, you can open a real account. Your practice account stays, so you can always try ideas first. The account switch on Home shows which one you're using.",
                            style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.padding(top = 12.dp))
                    }
                    3 -> {
                        Title("Make your first practice purchase", "Pick one. You buy a dollar amount, so you don't need to afford a whole share.")
                        Guide.PICKS.forEach { p -> Choice("${p.title}  ·  ${p.symbol}", p.body, pick == p.symbol, enabled = bought == null) { pick = p.symbol } }
                        Text("How much practice money?", style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(top = 12.dp, bottom = 8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Guide.AMOUNTS.forEach { a -> Pill(Fmt.money(a.toDouble()).removeSuffix(".00"), amount == a) { if (bought == null) amount = a } }
                        }
                        Text("This is a market order: it buys right away at the current price, or when the market opens if it is closed now.",
                            style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 10.dp))
                        Banner(bought, Pal.up, Modifier.padding(top = 12.dp))
                        Banner(err, Pal.down, Modifier.padding(top = 12.dp))
                    }
                    4 -> {
                        Title("Keep your account safe", "Two-factor sign-in asks for a code from your phone's authenticator app, so a stolen password alone can't open your account.")
                        val on = app.user.optBoolean("totpEnabled")
                        Glass(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
                            Text(if (on) "Two-factor sign-in is on." else "Two-factor sign-in is off.", style = MaterialTheme.typography.titleSmall, color = if (on) Pal.up else MaterialTheme.colorScheme.onSurface)
                            if (!on) SoftButton("Turn it on", Modifier.padding(top = 10.dp).fillMaxWidth()) { app.open(Screen.Security) }
                        }
                        Glass(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text("Lock the app", style = MaterialTheme.typography.titleSmall)
                                    Text("Ask for your fingerprint, face or screen lock when Brightolio opens.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                                }
                                Switch(lock, onCheckedChange = { lock = it; app.prefs.appLock = it })
                            }
                        }
                    }
                    else -> {
                        Title("You're set up", "Here's where to go next, based on what you told us:")
                        Guide.next(goal).forEach { x -> Choice(x.title, x.body, false, arrow = true) { finish(x.path) } }
                        Glass(Modifier.fillMaxWidth().padding(top = 12.dp)) {
                            Text("Ready for real money?", style = MaterialTheme.typography.titleSmall)
                            Text("Connect the brokerage you already use, or open a new account, from Account → Accounts. Practice stays available.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                        }
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(20.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
            if (step > 1) SoftButton("Back", tint = Pal.muted) { go(step - 1) }
            val label = when {
                step == 1 -> "Next"
                step == 2 -> "Got it"
                step == 3 && bought == null -> "Buy ${Fmt.money(amount.toDouble()).removeSuffix(".00")} of $pick"
                step == Guide.STEPS -> "Go to my portfolio"
                else -> "Next"
            }
            GradientButton(label, Modifier.weight(1f), busy = busy) {
                when {
                    step == 3 && bought == null -> {
                        busy = true; err = null
                        scope.launch {
                            try {
                                val o = Api.post("/orders", Guide.order(pick, amount))
                                val q = o.optDouble("qty").takeIf { !it.isNaN() && it > 0 }
                                bought = "Done! You bought ${q?.let { Fmt.qty(it) + " shares" } ?: "shares"} of $pick with practice money. You'll see it under Positions."
                                app.version++
                            } catch (e: ApiException) { err = e.message } finally { busy = false }
                        }
                    }
                    step == Guide.STEPS -> finish("/app#/positions")
                    else -> go(step + 1)
                }
            }
            if (step == 3 && bought == null) SoftButton("Skip", tint = Pal.muted) { go(4) }
        }
    }
}

@Composable
private fun StepDots(step: Int, total: Int, modifier: Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (i in 1..total) {
            val c by animateColorAsState(if (i <= step) MaterialTheme.colorScheme.primary else Pal.faint.copy(alpha = 0.4f), label = "dot")
            Box(Modifier.height(6.dp).width(if (i == step) 22.dp else 6.dp).clip(CircleShape).background(c))
        }
        Spacer(Modifier.width(6.dp))
        Text("Step $step of $total", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
    }
}

@Composable
private fun Title(title: String, lead: String) {
    Text(title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 8.dp))
    Text(lead, style = MaterialTheme.typography.bodyLarge, color = Pal.muted, modifier = Modifier.padding(top = 6.dp, bottom = 10.dp))
}

@Composable
private fun Fact(k: String, v: String) {
    Glass(Modifier.fillMaxWidth().padding(vertical = 4.dp), padding = 14.dp) {
        Text(k, style = MaterialTheme.typography.titleSmall)
        Text(v, style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
    }
}

@Composable
private fun Choice(title: String, body: String, on: Boolean, enabled: Boolean = true, arrow: Boolean = false, onClick: () -> Unit) {
    val primary = MaterialTheme.colorScheme.primary
    val border by animateColorAsState(if (on) primary else Color.Transparent, label = "choice")
    Glass(Modifier.fillMaxWidth().padding(vertical = 5.dp).clip(RoundedCornerShape(24.dp)).border(2.dp, border, RoundedCornerShape(24.dp))
        .pressable(enabled = enabled, scaleTo = 0.98f, label = title, onClick = onClick), padding = 14.dp) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleSmall)
                Text(body, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
            }
            if (arrow) Text("→", style = MaterialTheme.typography.titleMedium, color = primary)
            else if (on) Box(Modifier.size(10.dp).clip(CircleShape).background(primary))
        }
    }
}

/** Learning center (MOBILE-30): lessons with quizzes (/api/learn) and the dictionary of terms. */
@Composable
fun LearnScreen() {
    val app = LocalApp.current
    var tab by rememberSaveable { mutableStateOf(0) }
    Column(Modifier.fillMaxSize().imePadding()) {
        BackHeader("Learning center") { app.back() }
        Segmented(listOf(0, 1), tab, { if (it == 0) "Lessons" else "Dictionary" }, Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) { tab = it }
        if (tab == 0) LessonsList() else Dictionary()
    }
}

@Composable
private fun LessonsList() {
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    val data = rememberLoaded(app.version) { Lessons.parse(Api.obj("/learn")) }
    var open by rememberSaveable { mutableStateOf<String?>(null) }
    val picked = remember { mutableStateMapOf<String, Int>() }
    val result = remember { mutableStateMapOf<String, Pair<Boolean, String>>() }
    LazyColumn(Modifier.fillMaxSize()) {
        item {
            Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth(), padding = 14.dp) {
                Text("Start here", style = MaterialTheme.typography.titleSmall)
                Text("The two-minute guide: practice money, a first practice purchase and keeping your account safe.", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                SoftButton("Open Get started", Modifier.padding(top = 10.dp).fillMaxWidth()) { app.open(Screen.Guide) }
            }
        }
        item { Text("Each lesson takes a few minutes. Options, crypto and margin open for real money after their lesson; practice is always open.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 6.dp)) }
        val list = data.data
        when {
            list == null && data.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(4) } }
            list == null -> item { Box(Modifier.padding(20.dp)) { Problem(data.error ?: "", data::refresh) } }
            else -> items(list, key = { it.id }) { l ->
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 5.dp).fillMaxWidth(), padding = 14.dp) {
                    Row(Modifier.fillMaxWidth().pressable(scaleTo = 0.99f, label = l.title) { open = if (open == l.id) null else l.id }, verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(l.title, style = MaterialTheme.typography.titleSmall)
                            Text("${l.minutes} min · ${l.quiz.size} question${if (l.quiz.size == 1) "" else "s"}", style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                        }
                        Tag(if (l.done) "Done" else "New", if (l.done) Pal.up else MaterialTheme.colorScheme.primary)
                    }
                    if (open == l.id) Column(Modifier.padding(top = 10.dp)) {
                        l.body.forEach { b -> Text("•  $b", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(vertical = 3.dp)) }
                        l.quiz.forEachIndexed { i, q ->
                            Text("${i + 1}. ${q.q}", style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 12.dp, bottom = 4.dp))
                            q.answers.forEachIndexed { j, a ->
                                val key = "${l.id}:$i"
                                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).pressable(scaleTo = 0.99f, label = a) { picked[key] = j }, verticalAlignment = Alignment.CenterVertically) {
                                    RadioButton(picked[key] == j, onClick = { picked[key] = j })
                                    Text(a, style = MaterialTheme.typography.bodyMedium)
                                }
                            }
                        }
                        result[l.id]?.let { (ok, msg) -> Banner(msg, if (ok) Pal.up else Pal.down, Modifier.padding(top = 10.dp)) }
                        SoftButton(if (l.done) "Take it again" else "Check answers", Modifier.padding(top = 10.dp).fillMaxWidth()) {
                            val mine = (0 until l.quiz.size).mapNotNull { i -> picked["${l.id}:$i"]?.let { i to it } }.toMap()
                            scope.launch {
                                try { Api.post("/learn/${l.id}", Lessons.answers(mine, l.quiz.size)); result[l.id] = true to "Well done: lesson complete."; data.refresh() }
                                catch (e: ApiException) { result[l.id] = false to (e.message ?: "Not quite. Try again.") }
                            }
                        }
                    }
                }
            }
        }
        item { Spacer(Modifier.height(24.dp)) }
    }
}

@Composable
private fun Dictionary() {
    var q by rememberSaveable { mutableStateOf("") }
    val shown = remember(q) { Glossary.search(q) }
    LazyColumn(Modifier.fillMaxSize()) {
        item {
            OutlinedTextField(q, { q = it.take(40) }, singleLine = true, shape = RoundedCornerShape(16.dp), colors = fieldColors(),
                placeholder = { Text("Search ${Glossary.TERMS.size} terms") }, leadingIcon = { Icon(Icons.Outlined.Search, null) },
                trailingIcon = { if (q.isNotEmpty()) IconButton(onClick = { q = "" }) { Icon(Icons.Filled.Close, "Clear") } },
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 6.dp))
        }
        if (shown.isEmpty()) item { Text("No term matches \"$q\".", style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.padding(20.dp)) }
        items(shown, key = { it.first }) { (k, d) ->
            Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
                Text(Glossary.title(k), style = MaterialTheme.typography.titleSmall)
                Text(d, style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
            }
        }
        item { Spacer(Modifier.height(24.dp)) }
    }
}
