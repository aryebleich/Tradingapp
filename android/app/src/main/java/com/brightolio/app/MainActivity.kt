package com.brightolio.app

import androidx.lifecycle.lifecycleScope
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.fragment.app.FragmentActivity
import com.google.android.play.core.appupdate.AppUpdateManager
import com.google.android.play.core.appupdate.AppUpdateManagerFactory
import com.google.android.play.core.appupdate.AppUpdateOptions
import com.google.android.play.core.install.InstallStateUpdatedListener
import com.google.android.play.core.install.model.AppUpdateType
import com.google.android.play.core.install.model.InstallStatus
import com.google.android.play.core.install.model.UpdateAvailability

/**
 * The one screen of the app (Jetpack Compose draws everything inside). It also runs the three things that
 * need an Activity: the splash screen, the app lock (BiometricPrompt) and Google Play's in-app updates.
 */
class MainActivity : FragmentActivity() {
    /** A sign-in code handed back by the browser (brightolio://signin?code=...). */
    private val handoff = mutableStateOf<String?>(null)
    private val unlocked = mutableStateOf(false)
    private val updateReady = mutableStateOf(false)
    private var stoppedAt = 0L
    private lateinit var prefs: Prefs
    private var updates: AppUpdateManager? = null
    private val updateFlow = registerForActivityResult(ActivityResultContracts.StartIntentSenderForResult()) {}
    private val installListener = InstallStateUpdatedListener { s -> if (s.installStatus() == InstallStatus.DOWNLOADED) updateReady.value = true }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        // Edge to edge (required from Android 15): the screens pad themselves for the system bars.
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        Api.init(this)
        Crashes.install(this)
        Crashes.sendPending(this, lifecycleScope)
        prefs = Prefs.of(this)
        readCode(intent)
        setContent {
            var theme by remember { mutableStateOf(prefs.theme) }
            BrightolioTheme(theme) {
                App(
                    handoff, prefs,
                    onTheme = { theme = it; prefs.theme = it },
                    lock = LockControl(unlocked, ::unlock),
                    updateReady = updateReady.value,
                    onUpdate = { updates?.completeUpdate() },
                )
            }
        }
        checkForUpdate()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        readCode(intent)
    }

    override fun onStop() {
        super.onStop()
        if (!isChangingConfigurations) stoppedAt = SystemClock.elapsedRealtime()
    }

    override fun onStart() {
        super.onStart()
        // Terminal kiosk: pinned again whenever the app comes back, and the screen kept on if asked.
        if (Kiosk.shouldPin(prefs.kiosk, Kiosk.pinned(this))) Kiosk.pin(this)
        Kiosk.keepAwake(this, prefs.keepAwake)
        // Locked again after a minute in the background.
        if (stoppedAt > 0 && SystemClock.elapsedRealtime() - stoppedAt > 60_000) unlocked.value = false
    }

    override fun onDestroy() {
        updates?.unregisterListener(installListener)
        super.onDestroy()
    }

    private fun readCode(i: Intent?) {
        val d = i?.data ?: return
        if (d.scheme == "brightolio" && d.host == "signin") { handoff.value = d.getQueryParameter("code"); return }
        Reset.token(d.toString(), Api.base)?.let { Reset.pending.value = it; return } // a password-reset link from the email
        // An app shortcut, or a Brightolio link from a text, email or notification (App Links): the matching screen.
        val go = Shortcuts.parse(d.toString()) ?: Links.pathOf(d.toString(), Api.base)?.let { Shortcuts.Go.Link(it) }
        if (go != null) Shortcuts.pending.value = go
    }

    /** Fingerprint, face or the phone's own screen lock. A phone with no lock at all is let in. */
    private fun unlock(onError: (String) -> Unit) {
        val how = BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
        if (BiometricManager.from(this).canAuthenticate(how) != BiometricManager.BIOMETRIC_SUCCESS) { unlocked.value = true; return }
        val prompt = BiometricPrompt(this, ContextCompat.getMainExecutor(this), object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) { unlocked.value = true }
            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                if (errorCode != BiometricPrompt.ERROR_USER_CANCELED && errorCode != BiometricPrompt.ERROR_CANCELED) onError(errString.toString())
            }
        })
        prompt.authenticate(
            BiometricPrompt.PromptInfo.Builder().setTitle("Unlock Brightolio").setSubtitle("Use your fingerprint, face or screen lock").setAllowedAuthenticators(how).build(),
        )
    }

    /** Google Play's flexible update: downloads in the background, then "A new version is ready · Restart". */
    private fun checkForUpdate() {
        try {
            val m = AppUpdateManagerFactory.create(this)
            updates = m
            m.registerListener(installListener)
            m.appUpdateInfo.addOnSuccessListener { info ->
                if (info.installStatus() == InstallStatus.DOWNLOADED) updateReady.value = true
                else if (info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE && info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE)) {
                    runCatching { m.startUpdateFlowForResult(info, updateFlow, AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).build()) }
                }
            }
        } catch (_: Exception) {
            // Not installed from Google Play (the downloaded APK): no in-app updates.
        }
    }
}

/** Opens a page of the website in the phone's browser tab, inside the app, in Brightolio's colours. */
fun openWeb(ctx: Context, path: String) {
    val url = if (path.startsWith("http")) path else Api.base + path
    // The app now opens Brightolio links itself (App Links), so a page meant for the browser (signing in
    // on the website, for one) names the browser explicitly; otherwise Android would hand it back to the app.
    val browser = androidx.browser.customtabs.CustomTabsClient.getPackageName(ctx, null)
    try {
        val tab = CustomTabsIntent.Builder().setShowTitle(true)
            .setDefaultColorSchemeParams(CustomTabColorSchemeParams.Builder().setToolbarColor(0xFF0B1120.toInt()).build())
            .build()
        if (browser != null) tab.intent.setPackage(browser)
        tab.launchUrl(ctx, Uri.parse(url))
    } catch (e: Exception) {
        val view = Intent(Intent.ACTION_VIEW, Uri.parse(url))
        view.selector = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_BROWSER)
        runCatching { ctx.startActivity(view) }
    }
}
