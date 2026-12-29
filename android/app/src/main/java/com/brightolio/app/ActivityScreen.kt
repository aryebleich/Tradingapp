@file:OptIn(ExperimentalMaterial3Api::class)

package com.brightolio.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ReceiptLong
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.NotificationsNone
import androidx.compose.material.icons.outlined.SouthWest
import androidx.compose.material.icons.outlined.NorthEast
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private enum class ActTab(val label: String) { Positions("Positions"), Orders("Orders"), Alerts("Alerts") }

private val WHEN = DateTimeFormatter.ofPattern("MMM d, h:mm a", Locale.US)

@Composable
fun ActivityScreen(pad: PaddingValues) {
    val app = LocalApp.current
    val scope = rememberCoroutineScope()
    var tab by rememberSaveable { mutableStateOf(ActTab.Positions) }
    val acct = rememberLoaded("pos", app.account, app.version, everyMs = 30_000, cache = "account:${app.account}") { Repo.account(app.account) }
    WatchHeld(acct, app.account) // POS-07: a closed position leaves the list at once
    val live = rememberLive(if (tab == ActTab.Positions) acct.data?.positions?.map { it.symbol }.orEmpty() else emptyList())
    val pos = rememberPositionsState()
    val orders = rememberLoaded(app.account, app.version, everyMs = 20_000, cache = "orders:${app.account}") { Repo.orders(app.account) }
    val alerts = rememberLoaded(app.version, cache = "alerts") { Repo.alerts() }
    var cancelling by remember { mutableStateOf<Order?>(null) }
    var note by remember { mutableStateOf<String?>(null) }

    PullToRefreshBox(
        isRefreshing = (orders.busy && orders.data != null) || (alerts.busy && alerts.data != null) || (acct.busy && acct.data != null),
        onRefresh = { orders.refresh(); alerts.refresh(); acct.refresh() }, modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(contentPadding = pad, modifier = Modifier.fillMaxSize()) {
            item { TabHeader("Activity", if (app.account == "paper") "Paper account" else app.accountName) }
            item { Segmented(ActTab.entries, tab, { it.label }, Modifier.padding(horizontal = 20.dp, vertical = 8.dp)) { tab = it } }
            item { Banner(note, Pal.up, Modifier.padding(horizontal = 20.dp)) }
            if (tab == ActTab.Positions) positionsItems(app, acct, live, pos)
            else if (tab == ActTab.Orders) {
                val list = orders.data
                when {
                    list == null && orders.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(5) } }
                    list == null -> item { Box(Modifier.padding(20.dp)) { Problem(orders.error ?: "", orders::refresh) } }
                    list.isEmpty() -> item { Empty(Icons.AutoMirrored.Outlined.ReceiptLong, "No orders yet", "Your orders and fills show up here.", "Place an order") { app.trade(null) } }
                    else -> {
                        val open = list.filter { it.open }
                        val done = list.filterNot { it.open }
                        if (open.isNotEmpty()) {
                            item { SectionTitle("Open", Modifier.padding(horizontal = 20.dp)) }
                            items(open, key = { "o" + it.id }) { o -> OrderRow(o, onCancel = { cancelling = o }) { app.asset(o.symbol) } }
                        }
                        if (done.isNotEmpty()) {
                            item { SectionTitle("History", Modifier.padding(horizontal = 20.dp).padding(top = 8.dp)) }
                            items(done, key = { "d" + it.id + it.at }) { o -> OrderRow(o, onCancel = null) { app.asset(o.symbol) } }
                        }
                    }
                }
            } else {
                val list = alerts.data
                when {
                    list == null && alerts.error == null -> item { Box(Modifier.padding(20.dp)) { SkeletonRows(4) } }
                    list == null -> item { Box(Modifier.padding(20.dp)) { Problem(alerts.error ?: "", alerts::refresh) } }
                    list.isEmpty() -> item { Empty(Icons.Outlined.NotificationsNone, "No alerts yet", "Open any stock and tap the bell to be told when it reaches your price.", "Find a stock") { app.open(Screen.Search) } }
                    else -> items(list, key = { it.id }) { a ->
                        Glass(Modifier.padding(horizontal = 20.dp, vertical = 5.dp).fillMaxWidth(), padding = 12.dp) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                TickerBadge(a.symbol, 40.dp)
                                Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f).pressable(scaleTo = 0.99f) { app.asset(a.symbol) }) {
                                    Text(a.describe(), style = MaterialTheme.typography.bodyMedium)
                                    Text(if (a.active) "On" else "Off", style = MaterialTheme.typography.bodySmall, color = if (a.active) Pal.up else Pal.muted)
                                }
                                Switch(a.active, onCheckedChange = { on ->
                                    scope.launch { try { Repo.setAlert(a.id, on); alerts.refresh() } catch (e: ApiException) { note = e.message } }
                                })
                                IconButton(onClick = {
                                    scope.launch { try { Repo.deleteAlert(a.id); alerts.refresh() } catch (e: ApiException) { note = e.message } }
                                }) { Icon(Icons.Outlined.DeleteOutline, "Delete alert", tint = Pal.muted) }
                            }
                        }
                    }
                }
            }
        }
    }
    pos.closing?.let { r -> ClosePositionSheet(r) { msg -> pos.closing = null; if (msg != null) { note = msg; acct.refresh(); orders.refresh() } } }
    cancelling?.let { o ->
        AlertDialog(
            onDismissRequest = { cancelling = null },
            title = { Text("Cancel this order?") },
            text = { Text("${o.side.replaceFirstChar { it.uppercase() }} ${o.symbol}${o.qty?.let { " · ${Fmt.qty(it)} shares" } ?: ""}. It will not fill after it is cancelled.") },
            confirmButton = {
                TextButton(onClick = {
                    cancelling = null
                    scope.launch {
                        try { Repo.cancel(o, app.account); note = "Order cancelled."; app.version++ }
                        catch (e: ApiException) { note = e.message }
                    }
                }) { Text("Cancel order", color = Pal.down) }
            },
            dismissButton = { TextButton(onClick = { cancelling = null }) { Text("Keep it") } },
        )
    }
}

@Composable
private fun OrderRow(o: Order, onCancel: (() -> Unit)?, onClick: () -> Unit) {
    val buy = o.side == "buy"
    val c = if (buy) Pal.up else Pal.down
    Glass(Modifier.padding(horizontal = 20.dp, vertical = 5.dp).fillMaxWidth(), padding = 12.dp, onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(40.dp).clip(RoundedCornerShape(14.dp)).background(c.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
                Icon(if (buy) Icons.Outlined.NorthEast else Icons.Outlined.SouthWest, null, tint = c)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text("${if (buy) "Buy" else "Sell"} ${o.symbol}", style = MaterialTheme.typography.titleMedium)
                val parts = listOfNotNull(o.qty?.let { "${Fmt.qty(it)} sh" }, o.notional?.let { Fmt.money(it) }, o.detail.takeIf { it.isNotBlank() })
                Text(parts.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 1)
                if (o.at > 0) Text(WHEN.format(Instant.ofEpochMilli(o.at).atZone(ZoneId.systemDefault())), style = MaterialTheme.typography.bodySmall, color = Pal.faint)
            }
            Column(horizontalAlignment = Alignment.End) {
                o.price?.let { Text(Fmt.price(it), style = MaterialTheme.typography.titleMedium.merge(Num)) }
                Tag(o.status.substringBefore(" ("), if (o.open) Pal.warn else if (o.status.contains("cancel") || o.status.contains("reject")) Pal.muted else c)
                if (onCancel != null) {
                    Spacer(Modifier.height(4.dp))
                    Text("Cancel", color = Pal.down, style = MaterialTheme.typography.labelLarge, modifier = Modifier.clip(RoundedCornerShape(8.dp)).pressable(onClick = onCancel).padding(horizontal = 6.dp, vertical = 4.dp))
                }
            }
        }
    }
}
