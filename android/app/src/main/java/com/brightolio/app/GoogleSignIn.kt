package com.brightolio.app

import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import org.json.JSONObject

/**
 * "Continue with Google" with the phone's own Google account picker, no browser: the server signs a
 * nonce, Google gives the app an ID token carrying it, and the server checks it with Google
 * (src/core/google.js appRouter) and answers with the app's session.
 * Needs an Android OAuth client for com.brightolio.app in Google Cloud (android/play/README.md).
 */
object GoogleSignIn {
    /** Null when the person closed the picker; an [ApiException] when it could not work. */
    suspend fun run(ctx: Context): JSONObject? {
        val n = Api.obj("/auth/google-app/nonce")
        val clientId = n.optString("clientId"); val nonce = n.optString("nonce")
        if (clientId.isBlank() || nonce.isBlank()) throw ApiException("Google sign-in is not set up yet. Use your email or phone instead.", 503)
        val option = GetSignInWithGoogleOption.Builder(clientId).setNonce(nonce).build()
        val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
        val cred = try {
            CredentialManager.create(ctx).getCredential(ctx, request).credential
        } catch (e: GetCredentialCancellationException) {
            return null
        } catch (e: GetCredentialException) {
            throw ApiException("Google sign-in isn't available on this phone right now. Use your email or phone, or \"Other ways\" below.", 0)
        }
        if (cred !is CustomCredential || cred.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) throw ApiException("Google sign-in did not finish. Please try again.", 0)
        val token = GoogleIdTokenCredential.createFrom(cred.data).idToken
        val r = Api.post("/auth/google-app", JSONObject().put("idToken", token).put("nonce", nonce))
        r.optString("token").takeIf { it.isNotBlank() }?.let { Api.remember(it) }
        return r
    }
}
