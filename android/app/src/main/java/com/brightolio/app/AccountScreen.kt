@file:OptIn(ExperimentalLayoutApi::class)

package com.brightolio.app

import androidx.compose.material.icons.outlined.BugReport
import androidx.compose.material.icons.outlined.Forum
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.AdminPanelSettings
import androidx.compose.material.icons.outlined.CardGiftcard
import androidx.biometric.BiometricManager
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.outlined.AccountBalance
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.AutoGraph
import androidx.compose.material.icons.outlined.CreditCard
import androidx.compose.material.icons.outlined.Fingerprint
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.RocketLaunch
import androidx.compose.material.icons.outlined.Savings
import androidx.compose.material.icons.outlined.School
import androidx.compose.material.icons.outlined.Security
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.SupportAgent
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.PushPin
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

private data class Link(val icon: ImageVector, val title: String, val path: String)

private val MONEY = listOf(
    Link(Icons.Outlined.CreditCard, "Plans & billing", "/app#/funding"),
    Link(Icons.Outlined.AccountBalance, "Brokerages & accounts (connect real money)", "/app#/brokers"),
    Link(Icons.Outlined.AccountBalanceWallet, "All accounts and groups", "/app#/accounts"),
    Link(Icons.Outlined.AutoGraph, "Strategies & bots", "/app#/strategies"),
)
private val LEARN = listOf(
    Link(Icons.Outlined.RocketLaunch, "Get started (guided setup)", "/app#/start"),
    Link(Icons.Outlined.Savings, "How investing can earn money", "/app#/earn"),
    Link(Icons.Outlined.School, "Short lessons", "/app#/learn"),
    Link(Icons.AutoMirrored.Outlined.MenuBook, "S&P 500 plan", "/app#/sp500"),
)
private val HELP = listOf(
    Link(Icons.Outlined.Security, "Account & security", "/app#/security"),
    Link(Icons.Outlined.SupportAgent, "Help & support", "/contact"),
    Link(Icons.Outlined.Language, "Everything else (full website)", "/app"),
)

@Composable
fun AccountScreen(pad: PaddingValues) {
    val app = LocalApp.current
    val open = web()
    val scope = rememberCoroutineScope()
    val u = app.user
    var ownerView by remember { mutableStateOf(false) }
    // Messages and calls is listed only for members who were given a number (GET /api/comms/status).
    val comms = rememberLoaded("comms-on") { runCatching { Comms.status(Api.obj("/comms/status")).enabled }.getOrDefault(false) }
    if (ownerView) OwnerViewSheet { ownerView = false }
    val who = u.optString("email").takeUnless { it.isBlank() || it.endsWith("@phone.invalid") } ?: u.optString("phone")
    val plan = u.optString("plan").ifBlank { "free" }.replaceFirstChar { it.uppercase() }
    LazyColumn(contentPadding = pad, modifier = Modifier.fillMaxSize()) {
        item { TabHeader("Account") }
        item {
            Glass(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(56.dp).clip(RoundedCornerShape(20.dp)).background(BrandGradient), contentAlignment = Alignment.Center) {
                        Text(who.take(1).uppercase().ifBlank { "B" }, color = Color.White, style = MaterialTheme.typography.headlineSmall)
                    }
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(who.ifBlank { "Signed in" }, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Spacer(Modifier.height(4.dp))
                        Tag("$plan plan", MaterialTheme.colorScheme.primary)
                    }
                }
                Spacer(Modifier.height(14.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    SoftButton("Manage plan", Modifier.weight(1f)) { app.open(Screen.Plans) }
                    SoftButton("Settings", Modifier.weight(1f), icon = Icons.Outlined.Settings) { app.open(Screen.Settings) }
                }
            }
        }
        item { Group("Money & trading", MONEY) { open(it) } }
        item { Group("Learn", LEARN) { open(it) } }
        item { Group("Share", listOf(Link(Icons.Outlined.CardGiftcard, "Invite friends", "/app#/referrals"))) { app.open(Screen.Invite) } }
        if (comms.data == true) item { Group("Messages", listOf(Link(Icons.Outlined.Forum, "Messages and calls", "native:comms"))) { app.open(Screen.Comms) } }
        item { Group("Help", HELP) { open(it) } }
        if (u.optString("role") == "admin") item {
            Group("Owner", listOf(
                Link(Icons.Outlined.AdminPanelSettings, "Admin", "native:admin"),
                Link(Icons.Outlined.Group, "Users", "native:users"),
                Link(Icons.Outlined.Visibility, TopBar.label(u), "native:view"),
                Link(Icons.Outlined.BugReport, "App errors (crash reports)", "native:errors"),
            )) { when (it) { "native:admin" -> app.open(Screen.Admin); "native:users" -> app.open(Screen.AdminUsers); "native:view" -> ownerView = true; else -> app.open(Screen.AppErrors) } }
        }
        item {
            Column(Modifier.padding(horizontal = 20.dp, vertical = 12.dp)) {
                SoftButton("Sign out", Modifier.fillMaxWidth(), icon = Icons.AutoMirrored.Outlined.Logout, tint = Pal.down) {
                    scope.launch { try { Api.post("/auth/logout") } catch (_: ApiException) {}; app.onSignOut() }
                }
                Spacer(Modifier.height(24.dp))
                // About: the app's only copy of the legal links and disclaimer (the website's footer wording).
                Text("About", style = MaterialTheme.typography.titleMedium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    for ((label, path) in Legal.LINKS) Text(label, color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge,
                        modifier = Modifier.clip(RoundedCornerShape(8.dp)).pressable { open(path) }.padding(vertical = 10.dp, horizontal = 6.dp))
                }
                Text(Legal.DISCLAIMER, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
                Spacer(Modifier.height(8.dp))
                Text("Brightolio ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.bodySmall, color = Pal.faint)
            }
        }
    }
}

@Composable
private fun Group(title: String, links: List<Link>, onOpen: (String) -> Unit) {
    Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) {
        Text(title, style = MaterialTheme.typography.labelMedium, color = Pal.muted, modifier = Modifier.padding(start = 4.dp, bottom = 6.dp))
        Glass(Modifier.fillMaxWidth(), padding = 6.dp) {
            for (l in links) Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).pressable(scaleTo = 0.98f) { onOpen(l.path) }.padding(horizontal = 12.dp, vertical = 14.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(l.icon, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(22.dp))
                Spacer(Modifier.width(14.dp))
                Text(l.title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
                Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, null, tint = Pal.faint)
            }
        }
    }
}

/** The app's own settings (kept on the phone). Account settings stay on the website. */
@Composable
fun SettingsScreen() {
    val app = LocalApp.current
    val ctx = LocalContext.current
    val open = web()
    val prefs = app.prefs
    var theme by remember { mutableStateOf(prefs.theme) }
    var lock by remember { mutableStateOf(prefs.appLock) }
    var kiosk by remember { mutableStateOf(prefs.kiosk) }
    var pinned by remember { mutableStateOf(Kiosk.pinned(ctx)) }
    var kioskErr by remember { mutableStateOf<String?>(null) }
    var awake by remember { mutableStateOf(prefs.keepAwake) }
    val canLock = remember {
        BiometricManager.from(ctx).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL) == BiometricManager.BIOMETRIC_SUCCESS
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding()) {
        BackHeader("Settings") { app.back() }
        Column(Modifier.padding(horizontal = 20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Glass(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.Palette, null, tint = MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(14.dp))
                    Text("Appearance", style = MaterialTheme.typography.titleMedium)
                }
                Spacer(Modifier.height(12.dp))
                Segmented(ThemeMode.entries, theme, { it.name }) { theme = it; app.onTheme(it) }
                Spacer(Modifier.height(16.dp))
                Text("Layout", style = MaterialTheme.typography.titleSmall)
                Spacer(Modifier.height(8.dp))
                Segmented(LayoutMode.entries, app.layout, { it.label }) { app.layout = it; prefs.layout = it }
                Text(
                    when (app.layout) {
                        LayoutMode.Auto -> "Uses the terminal layout on short screens, like the 4-inch Brightolio terminal."
                        LayoutMode.Terminal -> "Smaller big numbers and charts, a flush bottom bar and a shorter keypad, with large touch targets."
                        LayoutMode.Standard -> "The full-size layout on every screen."
                    },
                    style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 8.dp),
                )
            }
            Glass(Modifier.fillMaxWidth(), padding = 6.dp) {
                Toggle(Icons.Outlined.Fingerprint, "App lock", if (canLock) "Ask for your fingerprint, face or screen lock when Brightolio opens." else "Set up a screen lock on your phone to use this.", lock, enabled = canLock) {
                    lock = it; prefs.appLock = it
                }
                Toggle(Icons.Outlined.PushPin, "Terminal kiosk", Kiosk.note(kiosk, pinned), kiosk) { on ->
                    val act = ctx.findActivity() as? androidx.fragment.app.FragmentActivity ?: return@Toggle
                    if (on) { kiosk = true; prefs.kiosk = true; Kiosk.pin(act); pinned = true }
                    else Kiosk.confirm(act, ok = { kiosk = false; prefs.kiosk = false; Kiosk.unpin(act); pinned = false }, onError = { kioskErr = it })
                }
                Banner(kioskErr, Pal.down, Modifier.padding(horizontal = 12.dp))
                Toggle(Icons.Outlined.LightMode, "Keep the screen on", "While Brightolio is open, for a counter terminal. Uses more battery.", awake) { on ->
                    awake = on; prefs.keepAwake = on; ctx.findActivity()?.let { Kiosk.keepAwake(it, on) }
                }
                Toggle(Icons.Outlined.VisibilityOff, "Hide amounts", "Show dots instead of your balance, today's change and position values, here and on the home-screen widget.", app.hide) { app.hideAmounts(it) }
            }
            Group("Account", listOf(
                Link(Icons.Outlined.Security, "Account & security (password, two-factor, devices)", "/app#/security"),
                Link(Icons.Outlined.AccountBalance, "Brokerages & accounts", "/app#/brokers"),
                Link(Icons.Outlined.Settings, "More settings: email, notifications, taxes (website)", "/app#/settings?web=1"),
            )) { open(it) }
            Spacer(Modifier.height(24.dp))
        }
    }
}

@Composable
private fun Toggle(icon: ImageVector, title: String, body: String, on: Boolean, enabled: Boolean = true, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).pressable(enabled = enabled, scaleTo = 0.99f) { onChange(!on) }.padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, tint = if (enabled) MaterialTheme.colorScheme.primary else Pal.faint)
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            Text(body, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        }
        Spacer(Modifier.width(8.dp))
        Switch(on, onCheckedChange = { onChange(it) }, enabled = enabled)
    }
}
