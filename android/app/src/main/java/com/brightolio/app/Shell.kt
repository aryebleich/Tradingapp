package com.brightolio.app

import androidx.compose.runtime.SideEffect
import androidx.activity.BackEventCompat
import androidx.activity.compose.BackHandler
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.ui.graphics.graphicsLayer
import kotlin.coroutines.cancellation.CancellationException
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.Explore
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.automirrored.filled.ReceiptLong
import androidx.compose.material.icons.filled.SwapVert
import androidx.compose.material.icons.outlined.AccountCircle
import androidx.compose.material.icons.outlined.Explore
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.launch
import org.json.JSONObject

enum class Tab(val label: String, val on: ImageVector, val off: ImageVector) {
    Home("Home", Icons.Filled.Home, Icons.Outlined.Home),
    Markets("Markets", Icons.Filled.Explore, Icons.Outlined.Explore),
    Activity("Activity", Icons.AutoMirrored.Filled.ReceiptLong, Icons.AutoMirrored.Outlined.ReceiptLong),
    Account("Account", Icons.Filled.AccountCircle, Icons.Outlined.AccountCircle),
}

/** Screens that open over the tabs and slide in from the side. */
sealed interface Screen {
    data class Asset(val symbol: String) : Screen
    data object Search : Screen
    data object Watchlist : Screen
    data object News : Screen
    data object Settings : Screen
    data object Scanner : Screen
    data object Brokers : Screen
    data object TradeTools : Screen
    data class Options(val symbol: String? = null) : Screen
    data class OptionContract(val symbol: String) : Screen
    data object Sp500 : Screen
    data object LevTrio : Screen
    data object LevOrb : Screen
    data object DayTrading : Screen
    data object Sectors : Screen
    data object Insiders : Screen
    data object Security : Screen
    data object Features : Screen
    data object Why : Screen
    data object Coach : Screen
    data object Strategies : Screen
    data object Performance : Screen
    data object Desk : Screen
    data object Margin : Screen
    data object Pause : Screen
    data object Xray : Screen
    data object Backtest : Screen
    data object Signals : Screen
    data object Inbox : Screen
    data object Catalog : Screen
    data object Assistant : Screen
    data object Calendar : Screen
    data object Dividends : Screen
    data object Tax : Screen
    data object AppErrors : Screen
    data object Guide : Screen
    data object Learn : Screen
    data object AiPicks : Screen
    data object Brief : Screen
    data object Bots : Screen
    data object Invite : Screen
    data object Earn : Screen
    data object Accounts : Screen
    data class Research(val symbol: String? = null) : Screen
    data class Analyze(val symbol: String? = null) : Screen
    data object Admin : Screen
    data object AdminUsers : Screen
    data object SupportInbox : Screen
    data object Admins : Screen
    data object AdminMoney : Screen
    data object Comms : Screen
    data object MarginRoom : Screen
    data object Panels : Screen
    data object Replay : Screen
    data object AccountWatch : Screen
    data class ChartTypes(val symbol: String? = null) : Screen
    data class LinkedOrders(val symbol: String? = null) : Screen
    data object Plans : Screen
    data class WalkOrder(val symbol: String? = null) : Screen
    data class Conditional(val symbol: String? = null) : Screen
    data object ExecQuality : Screen
    /** A page of the website inside the app, signed in (WebScreen.kt). */
    data class Web(val path: String) : Screen
}

/** An order ticket that is open as a sheet. */
data class Ticket(val symbol: String?, val side: String = "buy")

/** Everything the screens share: who is signed in, which account, the watchlist, where we are. */
@Stable
class AppState(val prefs: Prefs, user: JSONObject, val onSignOut: () -> Unit, val onTheme: (ThemeMode) -> Unit) {
    var user by mutableStateOf(user)
    var tab by mutableStateOf(Tab.Home)
    val stack = mutableStateListOf<Screen>()
    var ticket by mutableStateOf<Ticket?>(null)
    var accounts by mutableStateOf(listOf(JSONObject().put("id", "paper").put("name", "Paper account").put("connected", true)))
    var account by mutableStateOf(prefs.account)
    var hide by mutableStateOf(prefs.hideAmounts)
    /** What Home's total value and today's change show (TopBar.scopes). */
    var hdrScope by mutableStateOf(prefs.hdrScope)
    fun scope(k: String) { hdrScope = k; prefs.hdrScope = k }
    var layout by mutableStateOf(prefs.layout)
    val watch = mutableStateListOf<String>().apply { addAll(prefs.watchlist) }

    /** Bumped after an order or an alert change, so the screens that show them reload. */
    var version by mutableIntStateOf(0)

    val acct: JSONObject? get() = accounts.firstOrNull { it.optString("id") == account }
    val live: Boolean get() = acct?.optBoolean("live") == true
    val accountName: String get() = if (account == "paper") "Paper" else acct?.optString("name")?.take(20) ?: "Account"

    /** Whether the last move went deeper (slide in from the right) or back. */
    var forward by mutableStateOf(true)
    fun open(s: Screen) { if (stack.lastOrNull() != s) { forward = true; stack.add(s) } }
    fun asset(symbol: String) { prefs.remember(symbol.uppercase()); open(Screen.Asset(symbol.uppercase())) }
    fun back(): Boolean = if (stack.isNotEmpty()) { forward = false; stack.removeAt(stack.lastIndex); true } else false
    fun trade(symbol: String?, side: String = "buy") { ticket = Ticket(symbol?.uppercase(), side) }
    fun pick(id: String) { account = id; prefs.account = id; version++ }

    /** Every connected account: paper, and the brokerage accounts connected here or on the website (live ones too). */
    suspend fun loadAccounts() {
        val a = Api.arr("/accounts").objects().filter { it.optBoolean("connected") }
        if (a.isNotEmpty()) accounts = a
        if (accounts.none { it.optString("id") == account }) pick("paper")
    }
    fun hideAmounts(v: Boolean) { hide = v; prefs.hideAmounts = v }
    fun watching(s: String) = s.uppercase() in watch
    fun toggleWatch(s: String) {
        val u = s.uppercase()
        val adding = u !in watch
        if (adding) watch.add(0, u) else watch.remove(u)
        prefs.watchlist = watch.toList()
        // The same change on the account's "My watchlist", so the website and other phones see it.
        if (Api.token != null) io.launch {
            runCatching {
                if (adding) Api.post("/watchlists/main/assets", JSONObject().put("symbol", u))
                else Api.call("DELETE", "/watchlists/main/assets/${java.net.URLEncoder.encode(u, "UTF-8")}")
            }
        }
    }

    private val io = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.IO)

    /** Brings in the account's "My watchlist"; the first time, this phone's own symbols are added to it. */
    suspend fun syncWatch() {
        val server = Api.obj("/watchlists/main").optJSONArray("assets")?.objects().orEmpty().map { it.optString("symbol").uppercase() }.filter { it.isNotBlank() }
        var merged = server
        if (!prefs.watchSynced) {
            for (x in WatchSync.toPush(watch.toList(), server)) runCatching { Api.post("/watchlists/main/assets", JSONObject().put("symbol", x)) }
            merged = WatchSync.merge(watch.toList(), server + WatchSync.toPush(watch.toList(), server))
            prefs.watchSynced = true
        } else merged = WatchSync.merge(watch.toList(), server)
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Main) {
            if (merged != watch.toList()) { watch.clear(); watch.addAll(merged); prefs.watchlist = merged }
        }
    }
    fun saveWatch() { prefs.watchlist = watch.toList() }
}

val LocalApp = staticCompositionLocalOf<AppState> { error("no AppState") }

/** The signed-in app: the tabs, the bottom bar (a side rail on tablets), the screens over them and the order sheet. */
@Composable
fun MainShell(app: AppState) {
    val holder = rememberSaveableStateHolder()
    // The accounts again each time the app comes to the front: one connected on the website shows up at once.
    val owner = androidx.lifecycle.compose.LocalLifecycleOwner.current
    val ctxForWidget = androidx.compose.ui.platform.LocalContext.current.applicationContext
    LaunchedEffect(owner) {
        owner.repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.RESUMED) { try { app.loadAccounts() } catch (_: ApiException) {}; try { app.syncWatch() } catch (_: Exception) {}; AccountWidget.refresh(ctxForWidget) }
    }
    // POSCL-01: an order that ran elsewhere (a schedule, a bot, the website, another phone) reloads the screens at once.
    LaunchedEffect(owner) { owner.repeatOnLifecycle(androidx.lifecycle.Lifecycle.State.STARTED) { HeldSync.follow { app.version++ } } }
    // An app shortcut (long-press the icon) once the app is signed in and unlocked.
    val shortcut = Shortcuts.pending.value
    LaunchedEffect(shortcut) { shortcut?.let { Shortcuts.pending.value = null; Shortcuts.run(app, it) } }
    // Get started (MOBILE-30) opens by itself once, while the practice account holds nothing yet.
    LaunchedEffect(Unit) {
        if (!app.prefs.guided) try {
            if (Guide.shouldOpen(app.prefs.guided, Repo.account("paper").positions.size)) app.open(Screen.Guide) else app.prefs.guided = true
        } catch (_: ApiException) {}
    }
    var backProgress by remember { mutableFloatStateOf(0f) }
    var backFromRight by remember { mutableStateOf(false) }
    PredictiveBackHandler(enabled = app.stack.isNotEmpty()) { events ->
        try {
            events.collect { e -> backFromRight = e.swipeEdge == BackEventCompat.EDGE_RIGHT; backProgress = e.progress }
            backProgress = 0f; app.back()
        } catch (e: CancellationException) { backProgress = 0f; throw e }
    }
    BackHandler(enabled = app.stack.isEmpty() && app.tab != Tab.Home) { app.tab = Tab.Home }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val compact = Compact.decide(app.layout, maxWidth.value, maxHeight.value)
        CompactScope(compact) {
        val wide = maxWidth >= 600.dp
        val twoPane = maxWidth >= 840.dp && app.stack.isNotEmpty()
        // Screens over the tabs; on large screens, beside them. The Android back swipe previews going back:
        // the screen shrinks and follows the finger, and letting go part-way cancels it (predictive back).
        val stackHost: @Composable (Modifier) -> Unit = { m ->
            Box(m.graphicsLayer {
                val p = backProgress
                if (p > 0f) {
                    scaleX = 1f - 0.08f * p; scaleY = 1f - 0.08f * p
                    translationX = (if (backFromRight) -1f else 1f) * size.width * 0.05f * p
                    shape = RoundedCornerShape((28 * p).dp); clip = true
                }
            }) {
                AnimatedContent(
                    app.stack.lastOrNull(),
                    transitionSpec = {
                        if (app.forward) (slideInHorizontally(tween(320)) { it } + fadeIn(tween(200))) togetherWith (slideOutHorizontally(tween(320)) { -it / 4 } + fadeOut(tween(220)))
                        else (slideInHorizontally(tween(300)) { -it / 4 } + fadeIn(tween(200))) togetherWith (slideOutHorizontally(tween(300)) { it } + fadeOut(tween(220)))
                    },
                    label = "stack",
                ) { s ->
                    SideEffect { Crashes.where = s?.let { it::class.simpleName } ?: app.tab.name.lowercase() }
                    if (s != null) Backdrop {
                        when (s) {
                            is Screen.Asset -> AssetScreen(s.symbol)
                            Screen.Search -> SearchScreen()
                            Screen.Watchlist -> WatchlistScreen()
                            Screen.News -> NewsScreen(null)
                            Screen.Settings -> SettingsScreen()
                            Screen.Scanner -> ScannerScreen()
                            Screen.Brokers -> BrokersScreen()
                            Screen.DayTrading -> DayTradingScreen()
                            Screen.Sectors -> SectorsScreen()
                            Screen.Insiders -> InsidersScreen()
                            Screen.Security -> SecurityScreen()
                            Screen.TradeTools -> TradeToolsScreen()
                            is Screen.Options -> OptionsScreen(s.symbol)
                            is Screen.OptionContract -> OptionContractScreen(s.symbol)
                            Screen.Sp500 -> Sp500Screen()
                            Screen.LevTrio -> LevTrioScreen()
                            Screen.LevOrb -> LevOrbScreen()
                            Screen.Features -> FeaturesScreen()
                            Screen.Why -> WhyScreen()
                            Screen.Coach -> CoachScreen()
                            Screen.Strategies -> StrategiesScreen()
                            Screen.Performance -> PerformanceScreen()
                            Screen.Desk -> DeskScreen()
                            Screen.Margin -> MarginScreen()
                            Screen.Pause -> PauseScreen()
                            Screen.Xray -> XrayScreen()
                            Screen.Backtest -> BacktestScreen()
                            Screen.Signals -> SignalsScreen()
                            Screen.Inbox -> InboxScreen()
                            Screen.Catalog -> CatalogScreen()
                            Screen.Assistant -> AssistantScreen()
                            Screen.Calendar -> CalendarScreen()
                            Screen.Dividends -> DividendsScreen()
                            Screen.Tax -> TaxScreen()
                            Screen.AppErrors -> AppErrorsScreen()
                            Screen.Guide -> GuideScreen()
                            Screen.Learn -> LearnScreen()
                            Screen.AiPicks -> AiPicksScreen()
                            Screen.Brief -> BriefScreen()
                            Screen.Bots -> BotsScreen()
                            Screen.Invite -> InviteScreen()
                            Screen.Earn -> EarnScreen()
                            Screen.SupportInbox -> SupportInboxScreen()
                            Screen.Admins -> AdminsScreen()
                            Screen.AdminMoney -> AdminMoneyScreen()
                            Screen.Comms -> CommsScreen()
                            Screen.MarginRoom -> MarginRoomScreen()
                            Screen.Panels -> PanelsScreen()
                            Screen.Replay -> ReplayScreen()
                            Screen.AccountWatch -> AccountWatchScreen()
                            is Screen.ChartTypes -> ChartTypesScreen(s.symbol)
                            is Screen.LinkedOrders -> LinkedOrdersScreen(s.symbol)
                            Screen.Plans -> PlansScreen()
                            is Screen.WalkOrder -> WalkOrderScreen(s.symbol)
                            is Screen.Conditional -> ConditionalScreen(s.symbol)
                            Screen.ExecQuality -> ExecQualityScreen()
                            Screen.Accounts -> AccountsScreen()
                            is Screen.Research -> ResearchScreen(s.symbol)
                            is Screen.Analyze -> AnalyzeScreen(s.symbol)
                            Screen.Admin -> AdminScreen()
                            Screen.AdminUsers -> AdminUsersScreen()
                            is Screen.Web -> WebScreen(s.path)
                        }
                    }
                }
            }
        }
        Backdrop {
            Row(Modifier.fillMaxSize()) {
                if (wide) SideRail(app)
                Box(Modifier.weight(1f).fillMaxHeight()) {
                    AnimatedContent(
                        app.tab,
                        transitionSpec = { (fadeIn(tween(220)) + scaleIn(initialScale = 0.985f, animationSpec = tween(220))) togetherWith fadeOut(tween(120)) },
                        label = "tabs",
                    ) { t ->
                        holder.SaveableStateProvider(t.name) {
                            val pad = PaddingValues(bottom = if (wide) 24.dp else if (compact) (Compact.BAR_DP + 16).dp else 112.dp)
                            Box(Modifier.fillMaxSize().widthIn(max = 840.dp)) {
                                when (t) {
                                    Tab.Home -> HomeScreen(pad)
                                    Tab.Markets -> MarketsScreen(pad)
                                    Tab.Activity -> ActivityScreen(pad)
                                    Tab.Account -> AccountScreen(pad)
                                }
                            }
                        }
                    }
                }
                if (twoPane) {
                    Box(Modifier.fillMaxHeight().width(1.dp).background(Pal.stroke))
                    stackHost(Modifier.weight(1.15f).fillMaxHeight())
                }
            }
            if (!wide) BottomBar(app, Modifier.align(Alignment.BottomCenter))

            if (!twoPane) stackHost(Modifier.fillMaxSize())
        }
        app.ticket?.let { TradeSheet(it) { app.ticket = null } }
        }
    }
}

@Composable
private fun BottomBar(app: AppState, modifier: Modifier) {
    val p = Pal
    val compact = LocalCompact.current
    // Terminal layout: a flush bar along the bottom edge (no floating margins), still 48 dp+ touch targets.
    val shape = if (compact) RoundedCornerShape(topStart = 20.dp, topEnd = 20.dp) else RoundedCornerShape(28.dp)
    val bg = if (p.dark) Color(0xFF111A31) else Color.White
    Box(
        (if (compact) modifier.fillMaxWidth().clip(shape).background(bg).navigationBarsPadding() else modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 16.dp, vertical = 10.dp)),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            (if (compact) Modifier.fillMaxWidth().height(Compact.BAR_DP.dp).border(1.dp, p.stroke, shape)
            else Modifier.widthIn(max = 520.dp).fillMaxWidth().height(68.dp).shadow(24.dp, shape, ambientColor = Color.Black, spotColor = Color.Black)
                .clip(shape).background(bg).border(1.dp, p.stroke, shape)).padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            NavItem(app, Tab.Home, Modifier.weight(1f))
            NavItem(app, Tab.Markets, Modifier.weight(1f))
            Box(Modifier.weight(1f), contentAlignment = Alignment.Center) { TradeButton { app.trade(null) } }
            NavItem(app, Tab.Activity, Modifier.weight(1f))
            NavItem(app, Tab.Account, Modifier.weight(1f))
        }
    }
}

@Composable
private fun TradeButton(onClick: () -> Unit) {
    Box(
        Modifier.size(52.dp).pressable(scaleTo = 0.9f, label = "Trade", onClick = onClick).shadow(12.dp, RoundedCornerShape(18.dp), spotColor = BrandA)
            .clip(RoundedCornerShape(18.dp)).background(BrandGradient),
        contentAlignment = Alignment.Center,
    ) { Icon(Icons.Filled.SwapVert, "Trade", tint = Color.White, modifier = Modifier.size(26.dp)) }
}

@Composable
private fun NavItem(app: AppState, t: Tab, modifier: Modifier) {
    val on = app.tab == t
    val tint by animateColorAsState(if (on) MaterialTheme.colorScheme.primary else Pal.faint, tween(200), label = "nav")
    val bg by animateColorAsState(if (on) MaterialTheme.colorScheme.primary.copy(alpha = 0.13f) else Color.Transparent, tween(200), label = "navbg")
    Column(
        modifier.fillMaxHeight().pressable(scaleTo = 0.9f, role = Role.Tab, label = t.label) {
            app.forward = false; app.stack.clear(); app.tab = t
        },
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
    ) {
        Box(Modifier.clip(RoundedCornerShape(12.dp)).background(bg).padding(horizontal = 14.dp, vertical = 4.dp)) {
            Icon(if (on) t.on else t.off, null, tint = tint, modifier = Modifier.size(24.dp))
        }
        Spacer(Modifier.height(2.dp))
        Text(t.label, style = MaterialTheme.typography.labelSmall, color = tint, maxLines = 1)
    }
}

@Composable
private fun SideRail(app: AppState) {
    Column(
        Modifier.fillMaxHeight().width(96.dp).windowInsetsPadding(WindowInsets.safeDrawing).padding(vertical = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        TradeButton { app.trade(null) }
        Spacer(Modifier.height(8.dp))
        for (t in Tab.entries) NavItem(app, t, Modifier.height(64.dp))
    }
}

/** The top of every tab: a large title, and actions on the right. */
@Composable
fun TabHeader(title: String, subtitle: String? = null, beta: Beta.Notice? = null, actions: @Composable () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().statusBarsPadding().padding(start = 20.dp, end = 12.dp, top = 14.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            if (subtitle != null) Row(verticalAlignment = Alignment.CenterVertically) {
                Text(subtitle, style = MaterialTheme.typography.labelMedium, color = Pal.muted)
                if (beta != null) BetaTag(beta, Modifier.padding(start = 8.dp))
            }
            Text(title, style = MaterialTheme.typography.headlineLarge)
        }
        actions()
    }
}

/** Opens a feature: the app's own screen when it has one (Native), else the website inside the app, signed in; before sign-in, a browser tab. */
@Composable
fun web(): (String) -> Unit {
    val ctx = LocalContext.current
    val app = LocalAppOrNull.current
    return { path ->
        when {
            app == null || Api.token == null -> openWeb(ctx, path)
            else -> app.open(Native.screenFor(path) ?: Screen.Web(path))
        }
    }
}

/** The AppState when signed in, null on the sign-in screens. */
val LocalAppOrNull = staticCompositionLocalOf<AppState?> { null }

/** Merging the phone's watchlist with the account's "My watchlist" (up to 30 symbols there). */
object WatchSync {
    const val MAX = 30
    /** The phone's symbols the account doesn't have yet, as many as fit. */
    fun toPush(local: List<String>, server: List<String>): List<String> = local.map { it.uppercase() }.filter { it !in server }.distinct().take((MAX - server.size).coerceAtLeast(0))
    /** The account's list is the truth; the phone's order is kept for the symbols both have, new ones after. */
    fun merge(local: List<String>, server: List<String>): List<String> {
        val s = server.map { it.uppercase() }.distinct()
        return local.map { it.uppercase() }.filter { it in s }.distinct() + s.filter { it !in local.map { l -> l.uppercase() } }
    }
}
