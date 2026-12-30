package com.brightolio.app

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/**
 * The website pages the app draws itself. A link to one of these paths opens the native screen; any other
 * path opens the website inside the app (WebScreen).
 */
object Native {
    fun screenFor(path: String): Screen? {
        if (path.contains("web=1")) return null // the website's own page on purpose (settings the app doesn't draw)
        val p = path.removePrefix(Api.base).substringBefore('?')
        return when (p) {
            "/app#/brokers" -> Screen.Brokers
            "/app#/daytrader" -> Screen.DayTrading
            "/app#/categories" -> Screen.Sectors
            "/app#/insiders" -> Screen.Insiders
            "/app#/security", "/app#/settings" -> Screen.Security
            "/app#/tradetools" -> Screen.TradeTools
            "/app#/options", "/app#/optionschain" -> Screen.Options()
            "/app#/sp500" -> Screen.Sp500
            "/app#/levtrio" -> Screen.LevTrio
            "/app#/levorb" -> Screen.LevOrb
            "/app#/strategies" -> Screen.Strategies
            "/app#/insights" -> Screen.Performance
            "/app#/active" -> Screen.Desk
            "/app#/margin" -> Screen.Margin
            "/app#/riskview" -> Screen.Xray
            "/app#/backtest" -> Screen.Backtest
            "/app#/aisignals" -> Screen.Signals
            "/app#/inbox" -> Screen.Inbox
            "/app#/watchlists" -> Screen.Watchlist
            "/app#/news" -> Screen.News
            "/app#/scanner" -> Screen.Scanner
            "/app#/pause" -> Screen.Pause
            "/app#/ai" -> Screen.Assistant
            "/app#/calendar" -> Screen.Calendar
            "/app#/tax" -> Screen.Tax
            "/app#/start" -> Screen.Guide
            "/app#/brief" -> Screen.Brief
            "/app#/bots" -> Screen.Bots
            "/app#/referrals" -> Screen.Invite
            "/app#/earn" -> Screen.Earn
            "/app#/accounts" -> Screen.Accounts
            "/app#/analyze" -> Screen.Analyze(Regex("[?&]symbol=([A-Za-z0-9.\\-]{1,12})").find(path)?.groupValues?.get(1)?.uppercase())
            "/app#/research" -> Screen.Research(Regex("[?&]symbol=([A-Za-z0-9.\\-]{1,12})").find(path)?.groupValues?.get(1)?.uppercase())
            "/app#/admin" -> Screen.Admin
            "/app#/admin-users" -> Screen.AdminUsers
            "/app#/admin-support" -> Screen.SupportInbox
            "/app#/admin-admins" -> Screen.Admins
            "/app#/admin-money" -> if ("web=1" in path) null else Screen.AdminMoney
            "/app#/newspicks", "/app#/signals/newspicks" -> Screen.AiPicks
            "/app#/learn" -> Screen.Learn
            "/app#/dividends", "/app#/wealth/dividends" -> Screen.Dividends
            else -> null
        }
    }
}

/** A button action that shows it is busy, and keeps the server's error or a short success line. */
@Stable
class Action(private val scope: CoroutineScope) {
    var busy by mutableStateOf(false)
    var error by mutableStateOf<String?>(null)
    var done by mutableStateOf<String?>(null)
    fun run(block: suspend () -> String?) {
        if (busy) return
        busy = true; error = null; done = null
        scope.launch {
            try { done = block() }
            catch (e: ApiException) { error = e.message }
            catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (e: Exception) { error = "Something went wrong. Try again." }
            finally { busy = false }
        }
    }
}

@Composable
fun rememberAction(): Action {
    val scope = rememberCoroutineScope()
    return remember { Action(scope) }
}

/** The success or error line under a form. */
@Composable
fun ActionResult(a: Action, modifier: Modifier = Modifier) {
    Column(modifier) {
        Banner(a.error, Pal.down)
        Banner(a.done, Pal.up)
    }
}

/** A text field in the app's style. */
@Composable
fun Input(value: String, onChange: (String) -> Unit, label: String, modifier: Modifier = Modifier, secret: Boolean = false, number: Boolean = false, hint: String? = null) {
    OutlinedTextField(
        value, onChange, label = { Text(label) }, singleLine = true, shape = RoundedCornerShape(16.dp), colors = fieldColors(),
        placeholder = hint?.let { { Text(it, color = Pal.faint) } },
        visualTransformation = if (secret) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
        keyboardOptions = KeyboardOptions(keyboardType = when { secret -> KeyboardType.Password; number -> KeyboardType.Number; else -> KeyboardType.Text }),
        modifier = modifier.fillMaxWidth(),
    )
}

/** A card with a title and a short line under it. */
@Composable
fun Section(title: String, body: String? = null, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Glass(modifier.fillMaxWidth()) {
        Text(title, style = MaterialTheme.typography.titleMedium)
        if (body != null) {
            Spacer(Modifier.height(4.dp))
            Text(body, style = MaterialTheme.typography.bodySmall, color = Pal.muted)
        }
        Spacer(Modifier.height(12.dp))
        content()
    }
}
