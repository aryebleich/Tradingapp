@file:OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)

package com.brightfolio.app

import androidx.compose.foundation.ExperimentalFoundationApi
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
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.KeyboardArrowUp
import androidx.compose.material.icons.outlined.SearchOff
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

private val POPULAR = listOf("AAPL", "NVDA", "MSFT", "TSLA", "AMZN", "GOOGL", "META", "SPY", "QQQ", "VOO", "BTC/USD", "ETH/USD")

@Composable
fun SearchScreen() {
    val app = LocalApp.current
    var q by remember { mutableStateOf("") }
    val focus = remember { FocusRequester() }
    val kb = LocalSoftwareKeyboardController.current
    LaunchedEffect(Unit) { delay(250); runCatching { focus.requestFocus() } }
    val hits = rememberLoaded(q) { if (q.isEmpty()) emptyList() else { delay(250); Repo.search(q) } }
    fun go(s: String) { kb?.hide(); app.asset(s) }

    Column(Modifier.fillMaxSize().imePadding()) {
        Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 8.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = { kb?.hide(); app.back() }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back") }
            OutlinedTextField(
                q, { q = it.uppercase().filter { c -> c.isLetterOrDigit() || c == '.' || c == '/' || c == ' ' }.take(24) },
                placeholder = { Text("Symbol or company") }, singleLine = true, shape = RoundedCornerShape(16.dp), colors = fieldColors(),
                trailingIcon = { if (q.isNotEmpty()) IconButton(onClick = { q = "" }) { Icon(Icons.Filled.Close, "Clear") } },
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Characters, imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { q.trim().takeIf { it.isNotEmpty() }?.let { go(hits.data?.firstOrNull()?.symbol ?: it.replace(" ", "")) } }),
                modifier = Modifier.weight(1f).focusRequester(focus),
            )
            Spacer(Modifier.width(8.dp))
        }
        LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(horizontal = 20.dp, vertical = 8.dp)) {
            if (q.isEmpty()) {
                val recent = app.prefs.recent
                if (recent.isNotEmpty()) {
                    item { Label("Recent") }
                    items(recent, key = { "r$it" }) { s -> ListRow(s, "", symbol = s, onClick = { go(s) }) }
                }
                item { Label("Popular") }
                item {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        for (s in POPULAR) Pill(s, false) { go(s) }
                    }
                }
            } else {
                val sym = q.replace(" ", "")
                val list = hits.data.orEmpty()
                if (list.none { it.symbol == sym } && sym.length <= 12) item { ListRow(sym, "Open $sym", symbol = sym, onClick = { go(sym) }) }
                items(list, key = { it.symbol }) { h ->
                    ListRow(h.symbol, listOf(h.name, h.exchange).filter { it.isNotBlank() }.joinToString(" · "), symbol = h.symbol, onClick = { go(h.symbol) }) {
                        val on = app.watching(h.symbol)
                        IconButton(onClick = { app.toggleWatch(h.symbol) }) {
                            Icon(if (on) Icons.Filled.Star else Icons.Outlined.StarOutline, if (on) "Remove from watchlist" else "Add to watchlist", tint = if (on) Pal.warn else Pal.muted)
                        }
                    }
                }
                if (!hits.busy && list.isEmpty() && hits.error != null) item {
                    Empty(Icons.Outlined.SearchOff, "Search needs a connected broker", "Type the exact symbol above (for example AAPL) to open it.")
                }
            }
        }
    }
}

@Composable
private fun Label(t: String) = Text(t, style = MaterialTheme.typography.labelMedium, color = Pal.muted, modifier = Modifier.padding(top = 14.dp, bottom = 6.dp))

/** The whole watchlist: live prices, swipe a row left to remove it, arrows to reorder. */
@Composable
fun WatchlistScreen() {
    val app = LocalApp.current
    val h = haptics()
    val syms = app.watch.toList()
    val snaps = rememberLoaded(syms.joinToString(), everyMs = 10_000) { Repo.snaps(syms) }
    val sparks = rememberLoaded(syms.joinToString()) { runCatching { Repo.sparks(syms) }.getOrDefault(emptyMap()) }
    var editing by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Watchlist", actions = {
            Text(if (editing) "Done" else "Edit", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge,
                modifier = Modifier.clip(RoundedCornerShape(10.dp)).pressable { editing = !editing }.padding(12.dp))
        }) { app.back() }
        LazyColumn(Modifier.fillMaxSize().navigationBarsPadding(), contentPadding = PaddingValues(horizontal = 20.dp, vertical = 8.dp)) {
            item { SearchField(Modifier) { app.open(Screen.Search) } }
            item { Spacer(Modifier.height(10.dp)) }
            if (syms.isEmpty()) item { Empty(Icons.Outlined.StarOutline, "Your watchlist is empty", "Search for a stock, fund or coin and tap the star.") }
            items(syms, key = { it }) { s ->
                val state = rememberSwipeToDismissBoxState(confirmValueChange = { v ->
                    if (v == SwipeToDismissBoxValue.EndToStart) { h.confirm(); app.toggleWatch(s); true } else false
                })
                SwipeToDismissBox(
                    state, enableDismissFromStartToEnd = false, modifier = Modifier.animateItem(),
                    backgroundContent = {
                        Box(Modifier.fillMaxSize().padding(vertical = 4.dp).clip(RoundedCornerShape(20.dp)).background(Pal.down.copy(alpha = 0.18f)).padding(horizontal = 20.dp), contentAlignment = Alignment.CenterEnd) {
                            Icon(Icons.Outlined.DeleteOutline, "Remove", tint = Pal.down)
                        }
                    },
                ) {
                    Box(Modifier.padding(vertical = 4.dp).clip(RoundedCornerShape(20.dp)).background(Pal.card).padding(horizontal = 4.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(Modifier.weight(1f)) { QuoteRow(s, snaps.data?.get(s), sparks.data?.get(s), Modifier.padding(horizontal = 0.dp)) { app.asset(s) } }
                            if (editing) {
                                val i = app.watch.indexOf(s)
                                IconButton(onClick = { if (i > 0) { app.watch.removeAt(i); app.watch.add(i - 1, s); app.saveWatch(); h.tick() } }, enabled = i > 0) { Icon(Icons.Outlined.KeyboardArrowUp, "Move up") }
                                IconButton(onClick = { if (i < app.watch.lastIndex) { app.watch.removeAt(i); app.watch.add(i + 1, s); app.saveWatch(); h.tick() } }, enabled = i < app.watch.lastIndex) { Icon(Icons.Outlined.KeyboardArrowDown, "Move down") }
                            }
                        }
                    }
                }
            }
            if (syms.isNotEmpty()) item {
                Text("Swipe a row to the left to remove it.", style = MaterialTheme.typography.bodySmall, color = Pal.faint, modifier = Modifier.padding(vertical = 14.dp))
            }
        }
    }
}
