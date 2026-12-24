package com.brightolio.app

import android.app.Activity
import android.app.ActivityManager
import android.content.Context
import android.content.ContextWrapper
import android.view.WindowManager
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity

/**
 * Terminal kiosk (MOBILE-24): keeps a Brightolio terminal on the app with Android's own screen pinning
 * (Activity.startLockTask). It needs no device-admin rights. Turning it off asks for the phone's
 * fingerprint, face or screen lock first, so a passer-by can't leave the app; Android's own way out of a
 * pinned app (hold Back and Overview) stays, and asks for the PIN when "Ask for PIN before unpinning" is on.
 * "Keep the screen on" keeps a counter terminal awake while Brightolio is open.
 */
object Kiosk {
    /** What Settings shows under the switch. */
    fun note(on: Boolean, pinned: Boolean) = when {
        on && pinned -> "Brightolio is pinned to the screen. Turning this off asks for your fingerprint, face or screen lock."
        on -> "Brightolio pins itself each time it opens. Android asks you to confirm the first time."
        else -> "For a Brightolio terminal: keeps the device on Brightolio until someone with the screen lock turns it off."
    }

    /** Pin again when the app comes back while kiosk is on (Android may have dropped the pin). */
    fun shouldPin(kiosk: Boolean, pinned: Boolean) = kiosk && !pinned

    fun pinned(ctx: Context): Boolean = runCatching {
        (ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).lockTaskModeState != ActivityManager.LOCK_TASK_MODE_NONE
    }.getOrDefault(false)

    fun pin(a: Activity) { runCatching { a.startLockTask() } }
    fun unpin(a: Activity) { runCatching { a.stopLockTask() } }

    fun keepAwake(a: Activity, on: Boolean) {
        if (on) a.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else a.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    /** Asks for the phone's lock, then runs [ok]. A phone with no lock at all goes straight through. */
    fun confirm(a: FragmentActivity, ok: () -> Unit, onError: (String) -> Unit) {
        val how = BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL
        if (BiometricManager.from(a).canAuthenticate(how) != BiometricManager.BIOMETRIC_SUCCESS) { ok(); return }
        BiometricPrompt(a, ContextCompat.getMainExecutor(a), object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = ok()
            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                if (errorCode != BiometricPrompt.ERROR_USER_CANCELED && errorCode != BiometricPrompt.ERROR_CANCELED) onError(errString.toString())
            }
        }).authenticate(
            BiometricPrompt.PromptInfo.Builder().setTitle("Leave kiosk mode").setSubtitle("Use your fingerprint, face or screen lock").setAllowedAuthenticators(how).build(),
        )
    }
}

fun Context.findActivity(): Activity? {
    var c: Context? = this
    while (c is ContextWrapper) { if (c is Activity) return c; c = c.baseContext }
    return null
}
