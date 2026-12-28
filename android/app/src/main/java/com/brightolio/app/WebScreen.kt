@file:OptIn(ExperimentalMaterial3Api::class)

package com.brightolio.app

import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView

/**
 * A page of the website inside the app, already signed in: the app's own session is handed to the
 * web view as its cookie, so a web feature never asks to sign in again and never leaves the app.
 * Links to other sites stay here too, except Google's sign-in pages (Google refuses embedded web
 * views) and app links (phone, email, maps), which open outside.
 */
object WebSession {
    private const val COOKIE = "qp_sid"

    /** Gives the web view the app's session. */
    fun share() {
        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(true)
        val t = Api.token ?: return
        val secure = if (Api.base.startsWith("https")) "; Secure" else ""
        cm.setCookie(Api.base, "$COOKIE=$t; Path=/; HttpOnly; SameSite=Lax$secure")
        cm.flush()
    }

    /** Signed in again on the website (another account): the app uses that session too. */
    fun takeBack() {
        val raw = CookieManager.getInstance().getCookie(Api.base).orEmpty()
        val v = Regex("(?:^|;\\s*)$COOKIE=([^;]*)").find(raw)?.groupValues?.get(1).orEmpty()
        if (v.isNotEmpty() && v != Api.token) Api.remember(v)
    }

    fun clear() {
        CookieManager.getInstance().removeAllCookies(null)
        CookieManager.getInstance().flush()
    }

    /** Google's sign-in pages refuse web views, and so do many brokers' (linked through SnapTrade); they open in a browser tab. */
    fun outside(uri: Uri): Boolean {
        val s = uri.scheme.orEmpty()
        if (s != "http" && s != "https") return true
        return uri.host.orEmpty().let { it == "accounts.google.com" || it.endsWith(".accounts.google.com") || it == "snaptrade.com" || it.endsWith(".snaptrade.com") }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun WebScreen(path: String) {
    val app = LocalApp.current
    val bg = if (Pal.dark) 0xFF070B16.toInt() else 0xFFF5F7FC.toInt()
    val ctx = LocalContext.current
    val url = remember(path) { if (path.startsWith("http")) path else Api.base + path }
    var title by remember { mutableStateOf("") }
    var progress by remember { mutableIntStateOf(0) }
    var canBack by remember { mutableStateOf(false) }
    var view by remember { mutableStateOf<WebView?>(null) }
    var pending by remember { mutableStateOf<ValueCallback<Array<Uri>>?>(null) }
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        pending?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r.resultCode, r.data) ?: if (r.resultCode == Activity.RESULT_OK) r.data?.data?.let { arrayOf(it) } else null)
        pending = null
    }
    fun close() { WebSession.takeBack(); app.back() }
    BackHandler { if (view?.canGoBack() == true) view?.goBack() else close() }

    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        Row(Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = { if (view?.canGoBack() == true) view?.goBack() else close() }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back") }
            Text(title.ifBlank { "Brightolio" }, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            IconButton(onClick = { view?.reload() }) { Icon(Icons.Outlined.Refresh, "Reload") }
            if (canBack) IconButton(onClick = { close() }) { Icon(Icons.Outlined.Close, "Close") }
        }
        AnimatedVisibility(progress in 1..99) {
            LinearProgressIndicator(progress = { progress / 100f }, Modifier.fillMaxWidth().height(2.dp), color = MaterialTheme.colorScheme.primary, trackColor = Color.Transparent)
        }
        AndroidView(
            modifier = Modifier.weight(1f).fillMaxWidth().navigationBarsPadding(),
            factory = { c ->
                WebSession.share()
                WebView(c).apply {
                    layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                    setBackgroundColor(bg)
                    CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.mediaPlaybackRequiresUserGesture = true
                    settings.setSupportMultipleWindows(false)
                    settings.userAgentString = settings.userAgentString + " BrightolioApp/" + BuildConfig.VERSION_NAME
                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(v: WebView, req: WebResourceRequest): Boolean {
                            val u = req.url
                            if (!WebSession.outside(u)) return false
                            if (u.scheme == "http" || u.scheme == "https") openWeb(c, u.toString())
                            else runCatching { c.startActivity(Intent(Intent.ACTION_VIEW, u)) }
                            return true
                        }
                        override fun doUpdateVisitedHistory(v: WebView, u: String?, reload: Boolean) {
                            canBack = v.canGoBack()
                            // Back on a page the app draws itself (after a broker's sign-in, or a link): show the app's screen.
                            val s = u?.takeIf { it != url && it.startsWith(Api.base) }?.let(Native::screenFor)
                            if (s != null) v.post { WebSession.takeBack(); app.back(); app.version++; app.open(s) }
                        }
                        override fun onPageFinished(v: WebView, u: String?) { canBack = v.canGoBack(); CookieManager.getInstance().flush() }
                    }
                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(v: WebView, p: Int) { progress = p }
                        override fun onReceivedTitle(v: WebView, t: String?) { title = t.orEmpty().removeSuffix(" · Brightolio").removeSuffix(" | Brightolio") }
                        override fun onShowFileChooser(v: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                            pending?.onReceiveValue(null)
                            pending = cb
                            return runCatching { pick.launch(params.createIntent()) }.isSuccess.also { if (!it) { pending = null; cb.onReceiveValue(null) } }
                        }
                    }
                    setDownloadListener { dl, ua, disposition, mime, _ -> download(c, dl, ua, disposition, mime) }
                    loadUrl(url)
                    view = this
                }
            },
        )
    }
    DisposableEffect(Unit) { onDispose { view?.let { it.stopLoading(); it.destroy() }; view = null } }
}

/** A file from the website (an export, a statement), saved to Downloads with the session. */
private fun download(ctx: Context, url: String, ua: String?, disposition: String?, mime: String?) {
    try {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { openWeb(ctx, url); return }
        val name = URLUtil.guessFileName(url, disposition, mime)
        val r = DownloadManager.Request(Uri.parse(url))
            .setMimeType(mime).setTitle(name)
            .addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url).orEmpty())
            .addRequestHeader("User-Agent", ua.orEmpty())
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
        (ctx.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager).enqueue(r)
        Toast.makeText(ctx, "Downloading $name", Toast.LENGTH_SHORT).show()
    } catch (e: Exception) {
        openWeb(ctx, url)
    }
}
