@file:OptIn(ExperimentalFoundationApi::class)

package com.brightolio.app

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Fingerprint
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.School
import androidx.compose.material.icons.automirrored.outlined.ShowChart
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.material3.Checkbox
import androidx.compose.material.icons.outlined.AccountCircle
import androidx.compose.material.icons.outlined.Smartphone
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import org.json.JSONObject

private enum class Phase { Loading, Welcome, SignedOut, Mfa, Confirm, MfaSetup, SignedIn }

/** The fingerprint / face / screen-lock gate, run by MainActivity. */
class LockControl(val unlocked: State<Boolean>, val unlock: (onError: (String) -> Unit) -> Unit)

@Composable
fun App(handoff: MutableState<String?>, prefs: Prefs, onTheme: (ThemeMode) -> Unit, lock: LockControl, updateReady: Boolean, onUpdate: () -> Unit) {
    var phase by remember { mutableStateOf(Phase.Loading) }
    var user by remember { mutableStateOf<JSONObject?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    suspend fun refreshMe() {
        try {
            // Never a loading screen that lasts forever: after 20 seconds, carry on as if offline.
            val me = withTimeout(20_000) { Api.obj("/auth/me") }
            val u = me.optJSONObject("user")
            user = u
            phase = when {
                u != null && u.optBoolean("confirmEmail") -> Phase.Confirm // EMAIL-01
                u != null && TwoStep.mustSetUp(u) -> Phase.MfaSetup // SEC-30
                u != null -> Phase.SignedIn
                me.optBoolean("mfaPending") -> Phase.Mfa
                else -> Phase.SignedOut
            }
        } catch (e: TimeoutCancellationException) {
            error = "Brightolio is taking too long to answer. Check your connection and try again."
            phase = if (Api.token != null) Phase.SignedIn.also { user = user ?: JSONObject() } else Phase.SignedOut
        } catch (e: ApiException) {
            error = e.message
            // Offline with a saved session: open the app; the screens show what could not load.
            phase = if (Api.token != null && e.status == 0) Phase.SignedIn.also { user = user ?: JSONObject() } else Phase.SignedOut
        }
    }
    LaunchedEffect(Unit) { if (Api.token == null) phase = if (prefs.welcomed) Phase.SignedOut else Phase.Welcome else refreshMe() }
    // Back from signing in on the website.
    LaunchedEffect(handoff.value) {
        val code = handoff.value ?: return@LaunchedEffect
        handoff.value = null
        phase = Phase.Loading
        try {
            val r = withTimeout(30_000) { Api.post("/auth/app-exchange", JSONObject().put("code", code)) }
            r.optString("token").takeIf { it.isNotBlank() }?.let { Api.remember(it) }
            refreshMe()
        } catch (e: ApiException) {
            error = e.message; phase = Phase.SignedOut
        } catch (e: TimeoutCancellationException) {
            error = "Brightolio is taking too long to answer. Please sign in again."; phase = Phase.SignedOut
        }
    }
    val signOut: () -> Unit = { Api.forget(); WebSession.clear(); user = null; phase = Phase.SignedOut }
    var signInNote by remember { mutableStateOf<String?>(null) }
    // EMAIL-01 and SEC-30: the server refused a change until the email is confirmed or two-factor is set up: open that screen.
    LaunchedEffect(Api.confirmNeeded.value) {
        if (Api.confirmNeeded.value) { Api.confirmNeeded.value = false; if (phase == Phase.SignedIn) refreshMe() }
    }
    // A password-reset link from the email, signed in or not. The reset signs every device out.
    Reset.pending.value?.let { token ->
        ResetPasswordScreen(token, onDone = {
            Reset.pending.value = null; signOut(); error = null; signInNote = "Your password is changed. Sign in with the new one."
        }, onCancel = { Reset.pending.value = null })
        return
    }

    AnimatedContent(phase, transitionSpec = { fadeIn(tween(300)) togetherWith fadeOut(tween(200)) }, label = "phase") { ph ->
        when (ph) {
            Phase.Loading -> Backdrop {
                Column(Modifier.align(Alignment.Center), horizontalAlignment = Alignment.CenterHorizontally) {
                    Brand()
                    Spacer(Modifier.height(28.dp))
                    MiniSpinner()
                }
            }
            Phase.Welcome -> Welcome { prefs.welcomed = true; phase = Phase.SignedOut }
            Phase.SignedOut -> SignIn(error, signInNote) { signInNote = null; scope.launch { error = null; refreshMe() } }
            Phase.Mfa -> MfaScreen(onDone = { scope.launch { refreshMe() } }, onCancel = { Api.forget(); phase = Phase.SignedOut })
            Phase.MfaSetup -> MfaSetupScreen(user ?: JSONObject(), onDone = { scope.launch { refreshMe() } }, onCancel = signOut)
            Phase.Confirm -> ConfirmEmailScreen(user?.optString("email").orEmpty(), onDone = { scope.launch { refreshMe() } }, onCancel = signOut)
            Phase.SignedIn -> {
                if (prefs.appLock && !lock.unlocked.value) LockScreen(lock, signOut)
                else {
                    val app = remember { AppState(prefs, user ?: JSONObject(), signOut, onTheme) }
                    LaunchedEffect(user) { user?.let { app.user = it } }
                    androidx.compose.runtime.CompositionLocalProvider(LocalApp provides app, LocalAppOrNull provides app) {
                        Box(Modifier.fillMaxSize()) {
                            MainShell(app)
                            UpdateBar(updateReady, onUpdate, Modifier.align(Alignment.TopCenter))
                        }
                    }
                }
            }
        }
    }
}

/** "An update is ready": shown when Google Play has downloaded a new version in the background. */
@Composable
private fun UpdateBar(ready: Boolean, onUpdate: () -> Unit, modifier: Modifier) {
    AnimatedVisibility(ready, enter = slideInVertically { -it } + fadeIn(), exit = slideOutVertically { -it } + fadeOut(), modifier = modifier) {
        Row(
            Modifier.safeDrawingPadding().padding(12.dp).clip(RoundedCornerShape(18.dp)).background(BrandGradient).padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("A new version is ready.", color = Color.White, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f, fill = false))
            Spacer(Modifier.width(12.dp))
            Text("Restart", color = Color.White, style = MaterialTheme.typography.labelLarge, modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(Color.White.copy(alpha = 0.2f)).pressable(onClick = onUpdate).padding(horizontal = 12.dp, vertical = 6.dp))
        }
    }
}

/** The logo and name. */
@Composable
fun Brand(modifier: Modifier = Modifier, size: Int = 84, beta: Beta.Notice? = null) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(size.dp).clip(RoundedCornerShape((size * 0.3).dp)).background(Brush.linearGradient(listOf(Color(0xFF0A1433), Color(0xFF1E4FD8)))), contentAlignment = Alignment.Center) {
            Image(painterResource(R.drawable.ic_launcher_foreground), null, Modifier.requiredSize((size * 1.6).dp))
        }
        Spacer(Modifier.height(14.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Brightolio", style = MaterialTheme.typography.headlineMedium)
            if (beta != null) BetaTag(beta, Modifier.padding(start = 10.dp))
        }
    }
}

// ---------------- welcome tour (first launch) ----------------

private data class Slide(val icon: ImageVector, val title: String, val body: String)

private val SLIDES = listOf(
    Slide(Icons.Outlined.School, "Practice first", "Start with a \$100,000 paper account. Try ideas, learn how orders work and build confidence with no real money."),
    Slide(Icons.AutoMirrored.Outlined.ShowChart, "Every move, at your fingertips", "Live quotes, touch charts you can drag through, market movers, news and company profiles in plain words."),
    Slide(Icons.Outlined.NotificationsActive, "Alerts that watch for you", "Set a price or a daily move and Brightolio tells you when it happens, so you don't have to stare at the screen."),
    Slide(Icons.Outlined.Lock, "Your broker, your money", "Trade on the brokerage account you choose. Real-money orders are always clearly marked, with a review before anything is sent."),
)

@Composable
internal fun Welcome(onDone: () -> Unit) {
    val pager = rememberPagerState { SLIDES.size }
    val scope = rememberCoroutineScope()
    Backdrop {
        Column(Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                Text("Skip", color = Pal.muted, style = MaterialTheme.typography.labelLarge, modifier = Modifier.clip(RoundedCornerShape(10.dp)).pressable(onClick = onDone).padding(10.dp))
            }
            HorizontalPager(pager, Modifier.weight(1f)) { i ->
                val s = SLIDES[i]
                Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                    Box(Modifier.size(132.dp).clip(RoundedCornerShape(44.dp)).background(BrandGradient), contentAlignment = Alignment.Center) {
                        Icon(s.icon, null, tint = Color.White, modifier = Modifier.size(60.dp))
                    }
                    Spacer(Modifier.height(40.dp))
                    Text(s.title, style = MaterialTheme.typography.displaySmall, textAlign = TextAlign.Center)
                    Spacer(Modifier.height(14.dp))
                    Text(s.body, style = MaterialTheme.typography.bodyLarge, color = Pal.muted, textAlign = TextAlign.Center, modifier = Modifier.widthIn(max = 420.dp))
                }
            }
            Row(Modifier.fillMaxWidth().padding(vertical = 20.dp), horizontalArrangement = Arrangement.Center) {
                repeat(SLIDES.size) { i ->
                    val w by animateDpAsState(if (pager.currentPage == i) 26.dp else 8.dp, label = "dot")
                    Box(Modifier.padding(horizontal = 4.dp).height(8.dp).width(w).clip(CircleShape).background(if (pager.currentPage == i) MaterialTheme.colorScheme.primary else Pal.faint.copy(alpha = 0.5f)))
                }
            }
            val last = pager.currentPage == SLIDES.lastIndex
            GradientButton(if (last) "Get started" else "Next") {
                if (last) onDone() else scope.launch { pager.animateScrollToPage(pager.currentPage + 1) }
            }
        }
    }
}

// ---------------- sign in ----------------

@Composable
fun fieldColors() = OutlinedTextFieldDefaults.colors(
    focusedContainerColor = Pal.card, unfocusedContainerColor = Pal.card,
    unfocusedBorderColor = Pal.stroke, focusedBorderColor = MaterialTheme.colorScheme.primary,
)

private enum class Mode { SignIn, Register, Forgot, Phone, PhoneCode }
private const val SLOW = "Brightolio is taking too long to answer. Check your connection and try again."

/** Every way to sign in, in the app: email, a new account, a reset link, a text code and Google. */
@Composable
internal fun SignIn(initialError: String?, initialNote: String? = null, onSignedIn: () -> Unit) {
    val signCtx = androidx.compose.ui.platform.LocalContext.current
    val prefs = remember { Prefs.of(signCtx) }
    // The beta notice before sign-in (MOBILE-36): from the server, so the Admin switch removes it here too.
    val beta = rememberLoaded("beta") { runCatching { Beta.parse(Api.obj("/public/features")) }.getOrNull() }.data
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var mode by rememberSaveable { mutableStateOf(Mode.SignIn) }
    var email by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var phone by rememberSaveable { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var agree by rememberSaveable { mutableStateOf(false) }
    var show by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf(initialError) }
    var note by remember { mutableStateOf(initialNote) }

    fun act(done: () -> Unit = { onSignedIn() }, call: suspend () -> Unit) {
        if (busy) return
        busy = true; err = null; note = null
        scope.launch {
            try { withTimeout(30_000) { call() }; done() }
            catch (e: ApiException) { err = e.message }
            catch (e: TimeoutCancellationException) { err = SLOW }
            finally { busy = false }
        }
    }
    fun go(m: Mode) { mode = m; err = null; note = null; code = "" }
    val validEmail = email.contains("@") && email.contains(".")
    val strong = password.length >= 10 && password.any { it.isLowerCase() } && password.any { it.isUpperCase() } && password.any { it.isDigit() }

    BackHandler(enabled = mode != Mode.SignIn) { go(if (mode == Mode.PhoneCode) Mode.Phone else Mode.SignIn) }
    Backdrop {
        Column(
            Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(24.dp),
            verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(Modifier.widthIn(max = 460.dp).fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                Brand(beta = beta)
                BetaMessage(beta, prefs, Modifier.padding(top = 12.dp))
                Spacer(Modifier.height(8.dp))
                Text(
                    when (mode) {
                        Mode.SignIn -> "Invest and trade from your phone. Start with \$100,000 of practice money."
                        Mode.Register -> "Create your free account. It comes with a \$100,000 paper account to practice."
                        Mode.Forgot -> "Enter your email and we'll send you a link to choose a new password."
                        Mode.Phone -> "Sign in with a code sent to the phone number on your account."
                        Mode.PhoneCode -> "Enter the 6-digit code we texted to $phone."
                    },
                    style = MaterialTheme.typography.bodyLarge, color = Pal.muted, textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(28.dp))
                val emailField = @Composable {
                    OutlinedTextField(
                        email, { email = it.trim() }, label = { Text("Email") }, singleLine = true, shape = RoundedCornerShape(16.dp), colors = fieldColors(),
                        modifier = Modifier.fillMaxWidth(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
                    )
                }
                val passwordField = @Composable { onGo: () -> Unit ->
                    OutlinedTextField(
                        password, { password = it }, label = { Text("Password") }, singleLine = true, shape = RoundedCornerShape(16.dp), colors = fieldColors(),
                        visualTransformation = if (show) VisualTransformation.None else PasswordVisualTransformation(),
                        trailingIcon = { IconButton(onClick = { show = !show }) { Icon(if (show) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility, if (show) "Hide password" else "Show password") } },
                        modifier = Modifier.fillMaxWidth(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Go),
                        keyboardActions = KeyboardActions(onGo = { onGo() }),
                    )
                }
                when (mode) {
                    Mode.SignIn -> {
                        val can = validEmail && password.isNotEmpty()
                        val login = { if (can) act { Api.post("/auth/login", JSONObject().put("email", email).put("password", password)) } }
                        emailField()
                        Spacer(Modifier.height(10.dp))
                        passwordField(login)
                        Text(
                            "Forgot password?", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge,
                            modifier = Modifier.align(Alignment.End).clip(RoundedCornerShape(10.dp)).pressable { go(Mode.Forgot) }.padding(10.dp),
                        )
                        GradientButton(if (busy) "Signing in…" else "Sign in", enabled = can && !busy, busy = busy) { login() }
                        OrLine()
                        SoftButton("Continue with Google", Modifier.fillMaxWidth(), icon = Icons.Outlined.AccountCircle, enabled = !busy) {
                            if (!busy) { busy = true; err = null
                                scope.launch {
                                    try { if (GoogleSignIn.run(ctx) != null) { onSignedIn() } }
                                    catch (e: ApiException) { err = e.message }
                                    finally { busy = false }
                                }
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        SoftButton("Continue with phone", Modifier.fillMaxWidth(), icon = Icons.Outlined.Smartphone, enabled = !busy) { go(Mode.Phone) }
                        Spacer(Modifier.height(6.dp))
                        Text(
                            "New here? Create a free account", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge,
                            modifier = Modifier.clip(RoundedCornerShape(10.dp)).pressable { go(Mode.Register) }.padding(12.dp),
                        )
                    }
                    Mode.Register -> {
                        val can = validEmail && strong && agree
                        val register = { if (can) act { Api.post("/auth/register", JSONObject().put("email", email).put("password", password).put("agree", true)) } }
                        emailField()
                        Spacer(Modifier.height(10.dp))
                        passwordField(register)
                        Text(
                            "At least 10 characters, with upper and lower case letters and a number.",
                            style = MaterialTheme.typography.bodySmall, color = if (password.isEmpty() || strong) Pal.muted else Pal.down,
                            modifier = Modifier.fillMaxWidth().padding(top = 6.dp, start = 4.dp),
                        )
                        Spacer(Modifier.height(8.dp))
                        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).pressable { agree = !agree }.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            Checkbox(agree, { agree = it })
                            Text("I agree to the Terms and the Privacy policy.", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("Read the Terms", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge, modifier = Modifier.clip(RoundedCornerShape(10.dp)).pressable { openWeb(ctx, "/terms") }.padding(8.dp))
                            Text("Read the Privacy policy", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge, modifier = Modifier.clip(RoundedCornerShape(10.dp)).pressable { openWeb(ctx, "/privacy") }.padding(8.dp))
                        }
                        Spacer(Modifier.height(10.dp))
                        GradientButton(if (busy) "Creating your account…" else "Create account", enabled = can && !busy, busy = busy) { register() }
                        BackLink("I already have an account") { go(Mode.SignIn) }
                    }
                    Mode.Forgot -> {
                        emailField()
                        Spacer(Modifier.height(16.dp))
                        GradientButton(if (busy) "Sending…" else "Send reset link", enabled = validEmail && !busy, busy = busy) {
                            var sent: JSONObject? = null
                            act(done = { note = Reset.sentNote(email, sent) }) { sent = Api.post("/auth/forgot", JSONObject().put("email", email)) }
                        }
                        BackLink("Back to sign in") { go(Mode.SignIn) }
                    }
                    Mode.Phone -> {
                        OutlinedTextField(
                            phone, { phone = it.filter { c -> c.isDigit() || c in "+ -()" }.take(20) }, label = { Text("Phone number") }, singleLine = true,
                            shape = RoundedCornerShape(16.dp), colors = fieldColors(), placeholder = { Text("845 555 1234") },
                            modifier = Modifier.fillMaxWidth(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Go),
                        )
                        Spacer(Modifier.height(16.dp))
                        GradientButton(if (busy) "Sending…" else "Text me a code", enabled = phone.count { it.isDigit() } >= 10 && !busy, busy = busy) {
                            act(done = { mode = Mode.PhoneCode; code = ""; note = "If this number is on a Brightolio account, the code is on its way." }) {
                                Api.post("/auth/phone/start", JSONObject().put("phone", phone))
                            }
                        }
                        BackLink("Back to sign in") { go(Mode.SignIn) }
                    }
                    Mode.PhoneCode -> {
                        CodeBoxes(code)
                        Spacer(Modifier.height(18.dp))
                        Keypad(decimal = false) { k ->
                            code = KeyInput.press(code, k, decimals = 0, maxLen = 6)
                            if (code.length == 6 && !busy) act { Api.post("/auth/phone/verify", JSONObject().put("phone", phone).put("code", code)) }
                        }
                        if (busy) { Spacer(Modifier.height(10.dp)); MiniSpinner() }
                        BackLink("Send a new code") { go(Mode.Phone) }
                    }
                }
                Banner(note, MaterialTheme.colorScheme.primary)
                Banner(err, Pal.down)
                if (mode == Mode.SignIn) {
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "Other ways (GitHub, passkey)", color = Pal.muted, style = MaterialTheme.typography.labelMedium,
                        modifier = Modifier.clip(RoundedCornerShape(10.dp)).pressable { openWeb(ctx, "/app?next=handoff#/login") }.padding(10.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun OrLine() {
    Row(Modifier.fillMaxWidth().padding(vertical = 18.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f).height(1.dp).background(Pal.stroke))
        Text("or", color = Pal.faint, style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(horizontal = 12.dp))
        Box(Modifier.weight(1f).height(1.dp).background(Pal.stroke))
    }
}

@Composable
internal fun BackLink(text: String, onClick: () -> Unit) {
    Spacer(Modifier.height(6.dp))
    Text(text, color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge, modifier = Modifier.clip(RoundedCornerShape(10.dp)).pressable(onClick = onClick).padding(12.dp))
}

@Composable
private fun MfaScreen(onDone: () -> Unit, onCancel: () -> Unit) {
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf("") }
    var err by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    BackHandler { onCancel() }
    fun send() {
        busy = true
        scope.launch {
            try { Api.post("/auth/mfa", JSONObject().put("code", code)); onDone() }
            catch (e: ApiException) { err = e.message; code = "" } finally { busy = false }
        }
    }
    Backdrop {
        Column(Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Column(Modifier.widthIn(max = 420.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text("Two-factor code", style = MaterialTheme.typography.headlineMedium)
                Spacer(Modifier.height(6.dp))
                Text("Enter the 6-digit code from your authenticator app.", color = Pal.muted, textAlign = TextAlign.Center)
                Spacer(Modifier.height(24.dp))
                CodeBoxes(code)
                Spacer(Modifier.height(18.dp))
                Keypad(decimal = false) { k ->
                    code = KeyInput.press(code, k, decimals = 0, maxLen = 6)
                    if (code.length == 6 && !busy) send()
                }
                Banner(err, Pal.down)
                Spacer(Modifier.height(8.dp))
                Text("Cancel", color = Pal.muted, style = MaterialTheme.typography.labelLarge, modifier = Modifier.clip(RoundedCornerShape(10.dp)).pressable(onClick = onCancel).padding(12.dp))
            }
        }
    }
}

/** EMAIL-01: a new member enters the 6-digit code we emailed (only while the owner's switch is on). */
@Composable
internal fun ConfirmEmailScreen(first: String, onDone: () -> Unit, onCancel: () -> Unit) {
    val scope = rememberCoroutineScope()
    var email by rememberSaveable { mutableStateOf(first) }
    var edit by rememberSaveable { mutableStateOf(false) }
    var typed by rememberSaveable { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var err by remember { mutableStateOf<String?>(null) }
    var note by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    fun act(call: suspend () -> Unit) {
        if (busy) return
        busy = true; err = null; note = null
        scope.launch {
            try { withTimeout(30_000) { call() } }
            catch (e: ApiException) { if (e.data?.optBoolean("done") == true) onDone() else err = e.message; code = "" }
            catch (e: TimeoutCancellationException) { err = SLOW; code = "" }
            finally { busy = false }
        }
    }
    BackHandler { if (edit) edit = false else onCancel() }
    Backdrop {
        Column(
            Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
        ) {
            Column(Modifier.widthIn(max = 420.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text("Check your email", style = MaterialTheme.typography.headlineMedium)
                Spacer(Modifier.height(6.dp))
                if (edit) {
                    Text("Type the right address and we'll send a new code.", color = Pal.muted, textAlign = TextAlign.Center)
                    Spacer(Modifier.height(18.dp))
                    OutlinedTextField(
                        typed, { typed = it.trim() }, label = { Text("Email") }, singleLine = true, shape = RoundedCornerShape(16.dp), colors = fieldColors(),
                        modifier = Modifier.fillMaxWidth(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Done),
                    )
                    Spacer(Modifier.height(16.dp))
                    GradientButton(if (busy) "Sending…" else "Send a code", enabled = typed.contains("@") && typed.contains(".") && !busy, busy = busy) {
                        act { val r = Api.post("/auth/confirm-email/email", JSONObject().put("email", typed)); email = r.optString("email", typed); edit = false; code = ""; note = "A new code is on its way." }
                    }
                    BackLink("Back") { edit = false; err = null }
                } else {
                    Text("Enter the 6-digit code we sent to $email.", color = Pal.muted, textAlign = TextAlign.Center)
                    Spacer(Modifier.height(24.dp))
                    CodeBoxes(code)
                    Spacer(Modifier.height(18.dp))
                    Keypad(decimal = false) { k ->
                        if (!busy) code = KeyInput.press(code, k, decimals = 0, maxLen = 6)
                        if (code.length == 6 && !busy) act { Api.post("/auth/confirm-email", JSONObject().put("code", code)); onDone() }
                    }
                    BackLink("Send a new code") { act { Api.post("/auth/confirm-email/resend"); code = ""; note = "A new code is on its way. The earlier one no longer works." } }
                    BackLink("Wrong address?") { typed = ""; err = null; note = null; edit = true }
                }
                Banner(note, MaterialTheme.colorScheme.primary)
                Banner(err, Pal.down)
                Spacer(Modifier.height(8.dp))
                Text("Sign out", color = Pal.muted, style = MaterialTheme.typography.labelLarge, modifier = Modifier.clip(RoundedCornerShape(10.dp)).pressable(onClick = onCancel).padding(12.dp))
            }
        }
    }
}

@Composable
private fun CodeBoxes(code: String) {
    // Six equal boxes that share the width, so the last one is never cut off on a narrow phone.
    Row(Modifier.fillMaxWidth().widthIn(max = 336.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        repeat(6) { i ->
            val on = i == code.length
            Box(
                Modifier.weight(1f).height(56.dp).clip(RoundedCornerShape(14.dp)).background(Pal.card)
                    .then(if (on) Modifier.background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)) else Modifier),
                contentAlignment = Alignment.Center,
            ) { Text(code.getOrNull(i)?.toString() ?: "", style = numStyle(MaterialTheme.typography.headlineSmall.fontSize)) }
        }
    }
}

@Composable
private fun LockScreen(lock: LockControl, onSignOut: () -> Unit) {
    var err by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { lock.unlock { err = it } }
    Backdrop {
        Column(Modifier.fillMaxSize().safeDrawingPadding().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Brand()
            Spacer(Modifier.height(28.dp))
            Box(Modifier.size(84.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)).pressable(label = "Unlock") { err = null; lock.unlock { err = it } }, contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.Fingerprint, "Unlock", tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(44.dp))
            }
            Spacer(Modifier.height(14.dp))
            Text("Brightolio is locked", style = MaterialTheme.typography.titleLarge)
            Text("Tap to unlock with your fingerprint, face or screen lock.", color = Pal.muted, textAlign = TextAlign.Center)
            Banner(err, Pal.down, Modifier.padding(top = 12.dp))
            Spacer(Modifier.height(30.dp))
            Text("Sign out instead", color = Pal.muted, style = MaterialTheme.typography.labelLarge, modifier = Modifier.clip(RoundedCornerShape(10.dp)).pressable(onClick = onSignOut).padding(12.dp))
        }
    }
}
