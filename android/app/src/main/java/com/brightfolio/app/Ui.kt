package com.brightfolio.app

import android.os.Build
import android.view.HapticFeedbackConstants
import android.view.View
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.ArrowDropUp
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// ---------------- haptics ----------------

/** Small vibrations: a tick while scrubbing or typing, a firm click on a confirmation, a buzz on an error. */
class Haptics(private val view: View, private val on: () -> Boolean) {
    private fun go(c: Int) { if (on()) view.performHapticFeedback(c) }
    fun tick() = go(HapticFeedbackConstants.CLOCK_TICK)
    fun tap() = go(HapticFeedbackConstants.VIRTUAL_KEY)
    fun confirm() = go(if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.LONG_PRESS)
    fun reject() = go(if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS)
    fun heavy() = go(HapticFeedbackConstants.LONG_PRESS)
}

val LocalHaptics = staticCompositionLocalOf<Haptics?> { null }

@Composable
fun haptics(): Haptics {
    val view = LocalView.current
    return LocalHaptics.current ?: remember(view) { Haptics(view) { true } }
}

// ---------------- touch ----------------

/** A press that shrinks a little and springs back, with a light tick: the app's one touch feel. */
@Composable
fun Modifier.pressable(enabled: Boolean = true, scaleTo: Float = 0.965f, role: Role = Role.Button, label: String? = null, onClick: () -> Unit): Modifier {
    val src = remember { MutableInteractionSource() }
    val pressed by src.collectIsPressedAsState()
    val scale by animateFloatAsState(if (pressed && enabled) scaleTo else 1f, spring(dampingRatio = 0.55f, stiffness = Spring.StiffnessMediumLow), label = "press")
    val h = haptics()
    return this
        .graphicsLayer { scaleX = scale; scaleY = scale }
        .clickable(interactionSource = src, indication = null, enabled = enabled, role = role, onClickLabel = label) { h.tap(); onClick() }
}

// ---------------- surfaces ----------------

/** The app's card: a soft surface with a hairline edge, rounded 24 dp. */
@Composable
fun Glass(
    modifier: Modifier = Modifier,
    shape: Shape = RoundedCornerShape(24.dp),
    padding: Dp = 18.dp,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val p = Pal
    var m = modifier.clip(shape).background(p.card).border(1.dp, p.stroke, shape)
    if (onClick != null) m = modifier.pressable(onClick = onClick).clip(shape).background(p.card).border(1.dp, p.stroke, shape)
    Column(m.padding(padding), content = content)
}

/** The page backdrop: two soft brand glows behind everything. */
@Composable
fun Backdrop(modifier: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) {
    val p = Pal
    val bg = MaterialTheme.colorScheme.background
    Box(
        modifier.fillMaxSize().background(bg).drawBehind {
            drawCircle(Brush.radialGradient(listOf(p.glowA, Color.Transparent), center = Offset(size.width * 0.1f, -size.width * 0.05f), radius = size.width * 0.9f), radius = size.width * 0.9f, center = Offset(size.width * 0.1f, -size.width * 0.05f))
            drawCircle(Brush.radialGradient(listOf(p.glowB, Color.Transparent), center = Offset(size.width * 1.05f, size.height * 0.28f), radius = size.width * 0.75f), radius = size.width * 0.75f, center = Offset(size.width * 1.05f, size.height * 0.28f))
        },
        content = content,
    )
}

/** The main action: the brand gradient, full width, 56 dp tall. */
@Composable
fun GradientButton(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, busy: Boolean = false, brush: Brush = BrandGradient, onClick: () -> Unit) {
    val shape = RoundedCornerShape(18.dp)
    Box(
        modifier.heightIn(min = 56.dp).fillMaxWidth().pressable(enabled = enabled && !busy, onClick = onClick).clip(shape)
            .background(if (enabled) brush else Brush.linearGradient(listOf(Pal.faint.copy(alpha = 0.35f), Pal.faint.copy(alpha = 0.35f)))),
        contentAlignment = Alignment.Center,
    ) {
        if (busy) CircularProgressIndicator(Modifier.size(22.dp), color = Color.White, strokeWidth = 2.5.dp)
        else Text(text, color = if (enabled) Color.White else Pal.muted, style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(horizontal = 18.dp))
    }
}

/** A quiet button: tinted surface, primary text. */
@Composable
fun SoftButton(text: String, modifier: Modifier = Modifier, icon: ImageVector? = null, tint: Color = MaterialTheme.colorScheme.primary, enabled: Boolean = true, onClick: () -> Unit) {
    val shape = RoundedCornerShape(16.dp)
    Row(
        modifier.heightIn(min = 48.dp).pressable(enabled = enabled, onClick = onClick).clip(shape).background(tint.copy(alpha = if (enabled) 0.12f else 0.05f)).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) { Icon(icon, null, tint = tint, modifier = Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)) }
        Text(text, color = if (enabled) tint else Pal.faint, style = MaterialTheme.typography.labelLarge, maxLines = 1)
    }
}

/** A round icon button on a tinted disc (quick actions). */
@Composable
fun ActionDisc(icon: ImageVector, label: String, modifier: Modifier = Modifier, tint: Color = MaterialTheme.colorScheme.primary, onClick: () -> Unit) {
    Column(modifier.pressable(label = label, onClick = onClick), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(56.dp).clip(RoundedCornerShape(20.dp)).background(tint.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = tint, modifier = Modifier.size(24.dp))
        }
        Spacer(Modifier.height(6.dp))
        Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface, maxLines = 1)
    }
}

/** A segmented control with a sliding highlight. */
@Composable
fun <T> Segmented(options: List<T>, selected: T, label: (T) -> String, modifier: Modifier = Modifier, accent: ((T) -> Color)? = null, onSelect: (T) -> Unit) {
    val h = haptics()
    Row(modifier.clip(RoundedCornerShape(14.dp)).background(Pal.cardHi).padding(4.dp)) {
        for (o in options) {
            val on = o == selected
            val tint = accent?.invoke(o)
            val onBg = tint?.copy(alpha = 0.2f) ?: if (Pal.dark) MaterialTheme.colorScheme.surfaceContainerHighest else Color.White
            val bg by animateColorAsState(if (on) onBg else Color.Transparent, tween(180), label = "seg")
            Box(
                Modifier.weight(1f).heightIn(min = 38.dp).clip(RoundedCornerShape(11.dp)).background(bg)
                    .clickable(role = Role.Tab) { if (!on) { h.tick(); onSelect(o) } },
                contentAlignment = Alignment.Center,
            ) {
                Text(label(o), style = MaterialTheme.typography.labelLarge, color = if (on) tint ?: MaterialTheme.colorScheme.onSurface else Pal.muted, maxLines = 1)
            }
        }
    }
}

/** A small pill chip (filters, ranges). */
@Composable
fun Pill(text: String, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val bg by animateColorAsState(if (selected) MaterialTheme.colorScheme.primary else Pal.cardHi, tween(160), label = "pill")
    Box(
        modifier.heightIn(min = 36.dp).pressable(scaleTo = 0.93f, role = Role.Tab, onClick = onClick).clip(CircleShape).background(bg).padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, style = MaterialTheme.typography.labelLarge, color = if (selected) MaterialTheme.colorScheme.onPrimary else Pal.muted)
    }
}

/** A coloured tag: PAPER, LIVE MONEY, DELAYED and so on. */
@Composable
fun Tag(text: String, color: Color, modifier: Modifier = Modifier) {
    Text(
        text.uppercase(), color = color, style = MaterialTheme.typography.labelSmall,
        modifier = modifier.clip(RoundedCornerShape(8.dp)).background(color.copy(alpha = 0.14f)).padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

/** Today's change as a coloured pill with an arrow. */
@Composable
fun ChangePill(pct: Double?, modifier: Modifier = Modifier, solid: Boolean = false) {
    val up = (pct ?: 0.0) >= 0
    val c = if (pct == null) Pal.muted else if (up) Pal.up else Pal.down
    Row(
        modifier.clip(RoundedCornerShape(10.dp)).background(if (solid) c else c.copy(alpha = 0.14f)).padding(start = 4.dp, end = 8.dp, top = 3.dp, bottom = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(if (up) Icons.Filled.ArrowDropUp else Icons.Filled.ArrowDropDown, null, tint = if (solid) Color.White else c, modifier = Modifier.size(18.dp))
        Text(if (pct == null) "-" else Fmt.pct(pct).removePrefix("+").removePrefix("-"), color = if (solid) Color.White else c, style = Num.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold))
    }
}

/** A ticker's round badge: its letters on a gradient picked from the symbol, so each one is recognisable. */
@Composable
fun TickerBadge(symbol: String, size: Dp = 44.dp) {
    val (a, b) = Badge.colors(symbol)
    Box(Modifier.size(size).clip(RoundedCornerShape(size * 0.34f)).background(Brush.linearGradient(listOf(Color(a), Color(b)))), contentAlignment = Alignment.Center) {
        Text(Badge.letters(symbol), color = Color.White, fontWeight = FontWeight.Bold, fontSize = (size.value * 0.32f).sp, fontFamily = Inter, maxLines = 1)
    }
}

/** Plain logic of the badge (BadgeTest). */
object Badge {
    private val PAIRS = listOf(
        0xFF2F6BFF to 0xFF13B5D6, 0xFF7C3AED to 0xFFDB2777, 0xFF059669 to 0xFF10B981, 0xFFEA580C to 0xFFF59E0B,
        0xFF0EA5E9 to 0xFF6366F1, 0xFFDC2626 to 0xFFF97316, 0xFF0891B2 to 0xFF22C55E, 0xFF4F46E5 to 0xFFA855F7,
    )
    fun colors(symbol: String): Pair<Long, Long> = PAIRS[Math.floorMod(symbol.uppercase().hashCode(), PAIRS.size)]
    fun letters(symbol: String): String {
        val base = symbol.uppercase().substringBefore('/').filter { it.isLetterOrDigit() }
        return base.take(if (base.length <= 3) 3 else 2).ifBlank { "?" }
    }
}

// ---------------- numbers ----------------

/**
 * An amount that rolls to its new value (tabular figures, so nothing jumps). Animates a 0 → 1 fraction and
 * works out the Double itself, so cents stay exact on large balances.
 */
@Composable
fun RollingMoney(value: Double?, style: TextStyle, color: Color = Color.Unspecified, hidden: Boolean = false, format: (Double) -> String = { Fmt.money(it) }) {
    val anim = remember { Animatable(1f) }
    val from = remember { doubleArrayOf(value ?: 0.0, value ?: 0.0) }
    LaunchedEffect(value) {
        if (value == null) return@LaunchedEffect
        val shown = from[0] + (from[1] - from[0]) * anim.value
        from[0] = shown; from[1] = value
        anim.snapTo(0f)
        anim.animateTo(1f, tween(650, easing = FastOutSlowInEasing))
    }
    val v = from[0] + (from[1] - from[0]) * anim.value
    Text(
        when { hidden -> "••••••"; value == null -> "-"; else -> format(v) },
        style = style.merge(Num), color = color, maxLines = 1,
        modifier = Modifier.semantics { contentDescription = if (hidden) "Amount hidden" else value?.let(format) ?: "unknown" },
    )
}

// ---------------- states ----------------

/** A shimmering placeholder while something loads. */
@Composable
fun Skeleton(modifier: Modifier = Modifier, shape: Shape = RoundedCornerShape(12.dp)) {
    val t = rememberInfiniteTransition(label = "sk")
    val x by t.animateFloat(-1f, 2f, infiniteRepeatable(tween(1300, easing = LinearEasing), RepeatMode.Restart), label = "skx")
    val base = Pal.cardHi
    val hi = if (Pal.dark) Color(0xFF243152) else Color(0xFFE2E8F4)
    Box(modifier.clip(shape).drawBehind {
        drawRect(Brush.linearGradient(listOf(base, hi, base), start = Offset(size.width * x - size.width, 0f), end = Offset(size.width * x, size.height)))
    })
}

@Composable
fun SkeletonRows(n: Int = 4) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        repeat(n) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Skeleton(Modifier.size(44.dp), RoundedCornerShape(15.dp))
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) { Skeleton(Modifier.width(90.dp).height(14.dp)); Spacer(Modifier.height(6.dp)); Skeleton(Modifier.width(150.dp).height(11.dp)) }
                Skeleton(Modifier.width(70.dp).height(18.dp))
            }
        }
    }
}

/** A calm problem note with Try again. The server's "busy" wording is not shown as an error. */
@Composable
fun Problem(message: String, onRetry: (() -> Unit)? = null) {
    val calm = message == Shed.TEXT
    Glass(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Outlined.CloudOff, null, tint = if (calm) Pal.muted else Pal.down, modifier = Modifier.size(22.dp))
            Spacer(Modifier.width(12.dp))
            Text(message, style = MaterialTheme.typography.bodyMedium, color = if (calm) Pal.muted else MaterialTheme.colorScheme.onSurface, modifier = Modifier.weight(1f))
            if (onRetry != null) { Spacer(Modifier.width(8.dp)); SoftButton("Try again", onClick = onRetry) }
        }
    }
}

@Composable
fun Empty(icon: ImageVector, title: String, body: String, action: String? = null, onAction: (() -> Unit)? = null) {
    Column(Modifier.fillMaxWidth().padding(vertical = 28.dp, horizontal = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(Modifier.size(64.dp).clip(RoundedCornerShape(22.dp)).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(30.dp))
        }
        Spacer(Modifier.height(14.dp))
        Text(title, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        Spacer(Modifier.height(4.dp))
        Text(body, style = MaterialTheme.typography.bodyMedium, color = Pal.muted, textAlign = TextAlign.Center)
        if (action != null && onAction != null) { Spacer(Modifier.height(16.dp)); SoftButton(action, onClick = onAction) }
    }
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier, action: String? = null, onAction: (() -> Unit)? = null) {
    Row(modifier.fillMaxWidth().padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
        if (action != null && onAction != null) Text(action, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary, modifier = Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = onAction).padding(8.dp))
    }
}

/** A short line that slides in (order sent, alert saved). */
@Composable
fun Banner(text: String?, color: Color, modifier: Modifier = Modifier) {
    AnimatedVisibility(text != null, enter = expandVertically() + fadeIn(), exit = shrinkVertically() + fadeOut(), modifier = modifier) {
        Text(
            text ?: "", color = color, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium,
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(color.copy(alpha = 0.12f)).padding(14.dp),
        )
    }
}

/** A row in a list: badge, two lines, and something on the right. */
@Composable
fun ListRow(
    title: String, subtitle: String, modifier: Modifier = Modifier, symbol: String? = null, leading: (@Composable () -> Unit)? = null,
    onClick: (() -> Unit)? = null, trailing: @Composable RowScope.() -> Unit = {},
) {
    Row(
        (if (onClick != null) modifier.pressable(scaleTo = 0.98f, onClick = onClick) else modifier).fillMaxWidth().padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        when { leading != null -> leading(); symbol != null -> TickerBadge(symbol) }
        if (leading != null || symbol != null) Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (subtitle.isNotBlank()) Text(subtitle, style = MaterialTheme.typography.bodySmall, color = Pal.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        trailing()
    }
}

/** Plain text sizes for numbers next to the theme's styles. */
fun numStyle(size: TextUnit, weight: FontWeight = FontWeight.SemiBold) = Num.copy(fontSize = size, fontWeight = weight)

/** A tiny spinner for inline refreshes. */
@Composable
fun MiniSpinner() = CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)

/** A dot that pulses: the market is open / data is live. */
@Composable
fun LiveDot(color: Color) {
    val t = rememberInfiniteTransition(label = "dot")
    val a by t.animateFloat(0.25f, 0.9f, infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "dota")
    Canvas(Modifier.size(10.dp)) {
        drawCircle(color.copy(alpha = a * 0.5f), radius = size.minDimension / 2)
        drawCircle(color, radius = size.minDimension / 4)
    }
}
