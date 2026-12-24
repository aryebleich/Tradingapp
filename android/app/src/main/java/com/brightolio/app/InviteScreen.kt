package com.brightolio.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject

/**
 * Invite & earn (MOBILE-33), the website's #/referrals: the member's invite link with Android's share sheet
 * and copy, friends who joined and subscribed, credit earned and bonus milestones (GET /api/referrals). The
 * offer names only what Admin → Money settings give: no free-trial line when there are no extra days and no
 * reward line when the credit is $0, as on the website. Nothing here pays money out: a reward is a credit
 * off the member's own next bill.
 */
object Invite {
    data class Milestone(val at: Int, val bonus: Double)
    data class Info(val link: String, val invited: Int, val paying: Int, val credit: Double, val reward: Double, val friendDays: Int, val milestones: List<Milestone>, val next: Milestone?)

    fun parse(o: JSONObject): Info {
        val ms = o.optJSONArray("milestones") ?: JSONArray()
        val n = o.optJSONObject("next")
        return Info(
            o.optString("link"), o.optInt("invited"), o.optInt("paying"), o.optDouble("credit", 0.0).takeUnless { it.isNaN() } ?: 0.0,
            o.optDouble("reward", 0.0).takeUnless { it.isNaN() } ?: 0.0, o.optInt("friendDays"),
            (0 until ms.length()).mapNotNull { ms.optJSONObject(it) }.map { Milestone(it.optInt("at"), it.optDouble("bonus", 0.0)) },
            n?.let { Milestone(it.optInt("at"), it.optDouble("bonus", 0.0)) },
        )
    }

    private fun money(v: Double) = Fmt.money(v).removeSuffix(".00")

    /** The headline and the body, worded as on the website (src: public/pages/schedule.js refHeadline, refBody). */
    fun headline(i: Info): String = listOf(
        if (i.friendDays > 0) "Give your friends ${i.friendDays} days free." else "Share Brightolio with your friends.",
        if (i.reward > 0) "Get ${money(i.reward)} for each one who subscribes." else "",
    ).filter { it.isNotBlank() }.joinToString(" ")

    fun body(i: Info): String = listOf(
        "Share your link.",
        if (i.friendDays > 0) "Friends who sign up with it get a ${i.friendDays}-day free trial." else "",
        if (i.reward > 0) "When one starts a paid plan, ${money(i.reward)} is credited to your account and taken off your next bill." else "",
    ).filter { it.isNotBlank() }.joinToString(" ")

    /** What the share sheet sends: one plain sentence and the link. */
    fun message(link: String) = "Backtest and automate your trading ideas with Brightolio: $link"

    /** How far to the next bonus, 0 to 1. */
    fun progress(i: Info): Float {
        val next = i.next ?: return 1f
        val prev = i.milestones.filter { it.at < next.at }.maxOfOrNull { it.at } ?: 0
        return ((i.paying - prev).toFloat() / (next.at - prev).coerceAtLeast(1)).coerceIn(0f, 1f)
    }

    fun share(ctx: Context, link: String) {
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, "Brightolio").putExtra(Intent.EXTRA_TEXT, message(link))
        ctx.startActivity(Intent.createChooser(send, "Share your invite link").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    fun copy(ctx: Context, link: String) {
        (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager)?.setPrimaryClip(ClipData.newPlainText("Brightolio invite link", link))
    }
}

@Composable
fun InviteScreen() {
    val app = LocalApp.current
    val ctx = LocalContext.current
    val data = rememberLoaded(app.version) { Invite.parse(Api.obj("/referrals")) }
    var copied by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize()) {
        BackHeader("Invite & earn") { app.back() }
        val i = data.data
        when {
            i == null && data.error == null -> Box(Modifier.padding(20.dp)) { SkeletonRows(4) }
            i == null -> Box(Modifier.padding(20.dp)) { Problem(data.error ?: "", data::refresh) }
            else -> Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
                Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth().clip(RoundedCornerShape(28.dp)).background(BrandGradient).padding(22.dp)) {
                    Text(Invite.headline(i), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold, color = Color.White)
                    Text(Invite.body(i), style = MaterialTheme.typography.bodyMedium, color = Color.White.copy(alpha = 0.9f), modifier = Modifier.padding(top = 8.dp))
                }
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
                    Text("Your invite link", style = MaterialTheme.typography.titleSmall)
                    Text(i.link, style = MaterialTheme.typography.bodyMedium.merge(Num), color = Pal.muted, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(vertical = 8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        GradientButton("Share", Modifier.weight(1f)) { Invite.share(ctx, i.link) }
                        SoftButton(if (copied) "Copied" else "Copy", Modifier.weight(1f).height(56.dp), icon = Icons.Outlined.ContentCopy) { Invite.copy(ctx, i.link); copied = true }
                    }
                }
                Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
                    Row {
                        InviteStat("Joined", i.invited.toString(), Modifier.weight(1f))
                        InviteStat("Subscribed", i.paying.toString(), Modifier.weight(1f))
                        InviteStat("Credit earned", Fmt.money(i.credit), Modifier.weight(1f), Pal.up)
                    }
                }
                if (i.milestones.isNotEmpty()) Glass(Modifier.padding(horizontal = 20.dp, vertical = 6.dp).fillMaxWidth()) {
                    Text("Bonus milestones", style = MaterialTheme.typography.titleSmall)
                    i.next?.let { n ->
                        val left = (n.at - i.paying).coerceAtLeast(0)
                        Text("$left more subscribed ${if (left == 1) "friend" else "friends"} to your next bonus of ${Fmt.money(n.bonus)}.", style = MaterialTheme.typography.bodySmall, color = Pal.muted, modifier = Modifier.padding(top = 4.dp))
                        LinearProgressIndicator(progress = { Invite.progress(i) }, modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp).height(8.dp).clip(RoundedCornerShape(4.dp)))
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                        i.milestones.forEach { m ->
                            val done = i.paying >= m.at
                            Column(Modifier.weight(1f).clip(RoundedCornerShape(16.dp)).background((if (done) Pal.up else Pal.faint).copy(alpha = 0.14f)).padding(vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                                Text("${m.at}", style = MaterialTheme.typography.titleMedium.merge(Num))
                                Text("friends", style = MaterialTheme.typography.labelSmall, color = Pal.muted)
                                Text("+${Fmt.money(m.bonus).removeSuffix(".00")}", style = MaterialTheme.typography.labelMedium, color = if (done) Pal.up else MaterialTheme.colorScheme.primary, textAlign = TextAlign.Center)
                            }
                        }
                    }
                }
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

@Composable
private fun InviteStat(k: String, v: String, modifier: Modifier, tint: Color? = null) {
    Column(modifier) {
        Text(k, style = MaterialTheme.typography.labelMedium, color = Pal.faint, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(v, style = MaterialTheme.typography.titleMedium.merge(Num), color = tint ?: MaterialTheme.colorScheme.onSurface)
    }
}
