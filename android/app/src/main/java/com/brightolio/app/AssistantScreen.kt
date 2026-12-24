@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.brightolio.app

import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.outlined.DeleteSweep
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

/**
 * The AI assistant on its own screen (MOBILE-28), the same as the website's #/ai (POST /api/ai/chat).
 * Every answer keeps the website's line on how sure it is and what it was built on. An order the
 * assistant prepares is never sent by itself: a practice order has a button (POST /api/ai/paper-order,
 * practice money only), and a real-money one opens the app's order ticket, which needs Review and Confirm.
 */
object Assistant {
    data class Order(val symbol: String, val side: String, val summary: String, val live: Boolean, val raw: JSONObject)
    data class Msg(val role: String, val text: String, val evidence: String = "", val order: Order? = null)

    /** Kept while the app runs, like the website keeps the chat in the browser. */
    val history = mutableStateListOf<Msg>()

    val SUGGEST = listOf("What do I own?", "Did my orders fill?", "AAPL price?", "Is NVDA in an uptrend?", "How is SPY doing this year?", "Buy 1 AAPL with practice money", "What is a Sharpe ratio?")

    /** The last 20 messages, as the server reads them. */
    fun body(list: List<Msg>): JSONObject = JSONObject().put("messages", JSONArray(list.filter { it.text.isNotBlank() }.takeLast(20).map { JSONObject().put("role", it.role).put("content", it.text) }))

    fun parse(o: JSONObject): Msg {
        val ev = o.optJSONObject("evidence")
        val evidence = ev?.let { e ->
            val basis = e.optJSONArray("basis")?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty().filter { it.isNotBlank() }
            listOf(e.optString("confidenceText"), if (basis.isEmpty()) "" else "Based on: ${basis.joinToString(", ")}.", e.optString("notAdvice")).filter { it.isNotBlank() }.joinToString(" ")
        }.orEmpty()
        val order = o.optJSONObject("order")?.let { r ->
            val sym = r.optString("symbol").uppercase()
            if (sym.isBlank()) null else Order(sym, if (r.optString("side") == "sell") "sell" else "buy", r.optString("summary").ifBlank { "${r.optString("side")} $sym" }, r.optBoolean("live"), r)
        }
        return Msg("assistant", o.optString("reply").ifBlank { "(no answer)" }, evidence, order)
    }
}

@Composable
fun AssistantScreen() {
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    var text by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val msgs = Assistant.history

    fun send(t: String) {
        val q = t.trim(); if (q.isEmpty() || busy) return
        msgs.add(Assistant.Msg("user", q)); text = ""; error = null; busy = true
        scope.launch {
            try { msgs.add(Assistant.parse(Api.post("/ai/chat", Assistant.body(msgs)))) }
            catch (e: ApiException) { msgs.removeAt(msgs.lastIndex); text = q; error = e.message }
            catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (e: Exception) { msgs.removeAt(msgs.lastIndex); text = q; error = "No connection. Try again." }
            finally { busy = false }
        }
    }
    // Speaking instead of typing: Android's own speech input (nothing is recorded by the app).
    val voice = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let { send(it) }
    }
    LaunchedEffect(msgs.size, busy) { if (msgs.isNotEmpty()) list.animateScrollToItem(msgs.size + if (busy) 1 else 0) }

    Column(Modifier.fillMaxSize().imePadding()) {
        BackHeader("AI assistant", actions = {
            if (msgs.isNotEmpty()) IconButton(onClick = { msgs.clear(); error = null }) { Icon(Icons.Outlined.DeleteSweep, "Start a new chat") }
        }) { app.back() }
        LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list, contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Column(Modifier.padding(horizontal = 4.dp)) {
                    Text("Ask about prices, your account, your orders or how something works. It can prepare a practice order; you place it.", style = MaterialTheme.typography.bodyMedium, color = Pal.muted)
                    if (msgs.isEmpty()) FlowRow(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (s in Assistant.SUGGEST) Pill(s, false) { send(s) }
                    }
                }
            }
            itemsIndexed(msgs) { i, m -> Bubble(m, i) }
            if (busy) item { Typing() }
        }
        error?.let { Banner(it, Pal.down, Modifier.padding(horizontal = 16.dp)) }
        Row(Modifier.fillMaxWidth().navigationBarsPadding().padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                text, { text = it.take(2000) }, placeholder = { Text("Ask anything") }, maxLines = 4, shape = RoundedCornerShape(22.dp), colors = fieldColors(),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send), keyboardActions = KeyboardActions(onSend = { send(text) }),
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.width(6.dp))
            if (text.isBlank()) IconButton(onClick = {
                runCatching {
                    voice.launch(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_PROMPT, "Ask Brightolio"))
                }.onFailure { error = "Speech input isn't available on this phone." }
            }, enabled = !busy) { Icon(Icons.Outlined.Mic, "Speak") }
            else IconButton(onClick = { send(text) }, enabled = !busy) { Icon(Icons.AutoMirrored.Filled.Send, "Send", tint = MaterialTheme.colorScheme.primary) }
        }
    }
}

@Composable
private fun Bubble(m: Assistant.Msg, index: Int) {
    val mine = m.role == "user"
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (mine) Arrangement.End else Arrangement.Start) {
        Column(
            Modifier.widthIn(max = 520.dp).fillMaxWidth(if (mine) 0.85f else 0.95f).clip(RoundedCornerShape(20.dp, 20.dp, if (mine) 6.dp else 20.dp, if (mine) 20.dp else 6.dp))
                .background(if (mine) MaterialTheme.colorScheme.primary.copy(alpha = 0.22f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
                .padding(14.dp).animateContentSize(),
        ) {
            Text(m.text, style = MaterialTheme.typography.bodyLarge)
            if (m.evidence.isNotBlank()) Text(m.evidence, style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(top = 8.dp))
            m.order?.let { OrderCard(it, index) }
        }
    }
}

@Composable
private fun OrderCard(o: Assistant.Order, index: Int) {
    val app = LocalApp.current
    val act = rememberAction()
    var gone by remember(index) { mutableStateOf(false) }
    if (gone) return
    Glass(Modifier.fillMaxWidth().padding(top = 10.dp), padding = 14.dp) {
        Tag(if (o.live) "Real money" else "Practice order", if (o.live) Pal.down else MaterialTheme.colorScheme.primary)
        Text(o.summary, style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 8.dp))
        if (o.live) {
            Text("Real-money orders open in the order ticket, where you review and confirm them.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 4.dp))
            SoftButton("Open in the order ticket", Modifier.fillMaxWidth().padding(top = 10.dp)) { app.trade(o.symbol, o.side) }
        } else {
            Text("Practice money only. Nothing is sent until you press the button.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 4.dp))
            act.done?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Pal.up, modifier = Modifier.padding(top = 8.dp)) }
            act.error?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = Pal.down, modifier = Modifier.padding(top = 8.dp)) }
            if (act.done == null) Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                SoftButton(if (act.busy) "Placing…" else "Place practice order", Modifier.fillMaxWidth(), enabled = !act.busy) {
                    act.run {
                        val r = Api.post("/ai/paper-order", o.raw)
                        val filled = r.optDouble("filledQty", 0.0)
                        "Sent to ${r.optString("destination", "practice")}: ${r.optString("status")}" + (if (filled > 0) ", ${Fmt.qty(filled)} filled" else "") + (r.num("avgPrice")?.let { " at ${Fmt.price(it)}" } ?: "") + "."
                    }
                }
                SoftButton("Cancel", Modifier.fillMaxWidth(), tint = Pal.muted, enabled = !act.busy) { gone = true }
            }
        }
    }
}

@Composable
private fun Typing() {
    val t = rememberInfiniteTransition(label = "typing")
    Row(Modifier.clip(RoundedCornerShape(20.dp)).background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f)).padding(horizontal = 18.dp, vertical = 16.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        for (i in 0..2) {
            val a by t.animateFloat(0.25f, 1f, infiniteRepeatable(tween(600, delayMillis = i * 150), RepeatMode.Reverse), label = "dot$i")
            Box(Modifier.size(8.dp).alpha(a).clip(CircleShape).background(MaterialTheme.colorScheme.onSurface))
        }
    }
}
