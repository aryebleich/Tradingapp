package com.brightolio.app

import android.content.Context
import android.os.Build
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Crash reports (ERR-01). When the app crashes, the report is written to a file before the app
 * closes; the next start sends it to POST /api/client-errors and deletes it. Only what the code was
 * doing goes: the error, the top of the stack, the screen's name, the app version and the phone model.
 * Never what was on the screen, and the server removes emails, numbers and tokens before keeping it.
 * Admins read the reports in Account → App errors.
 */
object Crashes {
    private const val FILE = "crash-report.json"
    /** The screen on top when the crash happened (set by the shell). */
    @Volatile var where: String = "home"

    fun device(): String = "Android ${Build.VERSION.RELEASE} · ${Build.MANUFACTURER} ${Build.MODEL}".take(80)

    /** The report for a crash (pure, apart from nothing: tested on its own). */
    fun reportOf(t: Throwable, where: String, version: String, device: String, fatal: Boolean = true): JSONObject {
        val root = generateSequence(t) { it.cause }.take(5).last()
        val name = root.javaClass.simpleName.ifBlank { root.javaClass.name }
        val message = (name + (root.message?.let { ": $it" } ?: "")).take(400)
        val frames = (root.stackTrace.filter { it.className.startsWith("com.brightolio") }.ifEmpty { root.stackTrace.toList() }).take(12)
        val stack = frames.joinToString("\n") { "at ${it.className.substringAfterLast('.')}.${it.methodName} (${it.fileName}:${it.lineNumber})" }
        return JSONObject().put("source", "android").put("message", message).put("stack", stack)
            .put("where", where.take(60)).put("version", version).put("device", device).put("fatal", fatal)
    }

    /** Catches crashes for the rest of the process; the system's own handler still runs after. */
    fun install(ctx: Context) {
        val dir = ctx.applicationContext.filesDir
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, e ->
            try { File(dir, FILE).writeText(reportOf(e, where, BuildConfig.VERSION_NAME, device()).toString()) } catch (_: Throwable) {}
            previous?.uncaughtException(thread, e)
        }
    }

    /** Sends a crash saved by the last run, then deletes it (kept for the next start if offline). */
    fun sendPending(ctx: Context, scope: CoroutineScope) {
        val f = File(ctx.applicationContext.filesDir, FILE)
        if (!f.exists()) return
        scope.launch(Dispatchers.IO) {
            try {
                Api.post("/client-errors", JSONObject(f.readText()))
                f.delete()
            } catch (e: ApiException) {
                if (e.status in 400..499) f.delete() // refused for good: never retried
            } catch (_: Exception) {
                f.delete() // unreadable
            }
        }
    }

    data class Group(val source: String, val message: String, val count: Int, val users: Int, val at: Long, val where: String, val version: String, val device: String, val stack: String, val fatal: Boolean)

    fun parse(o: JSONObject): List<Group> {
        val a = o.optJSONArray("errors") ?: JSONArray()
        return (0 until a.length()).mapNotNull { a.optJSONObject(it) }.map {
            Group(it.optString("source"), it.optString("message"), it.optInt("count"), it.optInt("users"), it.optLong("at"),
                it.optString("where"), it.optString("version"), it.optString("device"), it.optString("stack"), it.optBoolean("fatal"))
        }
    }

    fun ago(at: Long, now: Long = System.currentTimeMillis()): String {
        val m = (now - at) / 60_000
        return when { m < 1 -> "just now"; m < 60 -> "$m min ago"; m < 1440 -> "${m / 60} h ago"; else -> "${m / 1440} d ago" }
    }
}

/** Account → App errors (admins only): the crash and error reports, newest first. */
@Composable
fun AppErrorsScreen() {
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    val data = rememberLoaded(app.version) { Crashes.parse(Api.obj("/admin/client-errors")) }
    var open by remember { mutableStateOf<String?>(null) }
    var note by remember { mutableStateOf<String?>(null) }
    Column(Modifier.fillMaxSize()) {
        BackHeader("App errors") { app.back() }
        LazyColumn(Modifier.fillMaxSize()) {
            item {
                Text("Crashes and errors from members' phones, each kind once. Emails, numbers and tokens are removed before they are kept; members are only counted.",
                    style = MaterialTheme.typography.bodyMedium, color = Pal.muted, modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp))
            }
            item { Banner(note, Pal.up, Modifier.padding(horizontal = 20.dp)) }
            val list = data.data
            when {
                list == null && data.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(4) } }
                list == null -> item { Box(Modifier.padding(20.dp)) { Problem(data.error ?: "", data::refresh) } }
                list.isEmpty() -> item { Text("No errors reported.", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(20.dp)) }
                else -> {
                    items(list, key = { it.source + it.message }) { g ->
                        Glass(Modifier.padding(horizontal = 20.dp, vertical = 5.dp).fillMaxWidth().pressable(scaleTo = 0.99f) { open = if (open == g.message) null else g.message }, padding = 14.dp) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Tag(if (g.source == "android") "App" else "Web", MaterialTheme.colorScheme.primary)
                                if (g.fatal) Tag("Crash", Pal.down)
                                Text("${g.count}× · ${g.users} members · ${Crashes.ago(g.at)}", style = MaterialTheme.typography.labelMedium, color = Pal.muted)
                            }
                            Spacer(Modifier.height(6.dp))
                            Text(g.message, style = MaterialTheme.typography.bodyMedium)
                            Text(listOf(g.where, g.version, g.device).filter { it.isNotBlank() }.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = Pal.faint)
                            if (open == g.message && g.stack.isNotBlank())
                                Text(g.stack, style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace), color = Pal.muted, modifier = Modifier.padding(top = 8.dp))
                        }
                    }
                    item {
                        SoftButton("Clear the list", Modifier.padding(20.dp).fillMaxWidth(), tint = Pal.muted) {
                            scope.launch { try { Api.call("DELETE", "/admin/client-errors"); note = "Cleared."; data.refresh() } catch (e: ApiException) { note = e.message } }
                        }
                    }
                }
            }
        }
    }
}
