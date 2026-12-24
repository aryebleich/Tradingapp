package com.brightolio.app

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp

/**
 * Terminal layout (MOBILE-23): for the 4-inch Brightolio terminal (720 × 1280, about 360 × 640 dp) and
 * other short screens. The bottom bar sits flush and lower, big numbers and charts are smaller, the order
 * keypad is shorter, and every touch target stays at least 48 dp.
 */
enum class LayoutMode(val label: String) { Auto("Automatic"), Terminal("Terminal"), Standard("Standard") }

object Compact {
    /** Automatic picks the terminal layout under 700 dp tall (the 4-inch terminal is about 640) or under 340 dp wide. */
    fun decide(mode: LayoutMode, widthDp: Float, heightDp: Float) = when (mode) {
        LayoutMode.Terminal -> true
        LayoutMode.Standard -> false
        LayoutMode.Auto -> heightDp < 700f || widthDp < 340f
    }

    /** Charts at about three quarters of their height. */
    fun chart(height: Dp, compact: Boolean): Dp = if (compact) height * 0.72f else height

    const val KEY_DP = 48
    const val BAR_DP = 60

    fun type(t: Typography) = t.copy(
        displayLarge = t.displayLarge.copy(fontSize = 34.sp, lineHeight = 40.sp),
        displayMedium = t.displayMedium.copy(fontSize = 30.sp, lineHeight = 36.sp),
        displaySmall = t.displaySmall.copy(fontSize = 26.sp, lineHeight = 32.sp),
        headlineLarge = t.headlineLarge.copy(fontSize = 24.sp, lineHeight = 30.sp),
        headlineMedium = t.headlineMedium.copy(fontSize = 21.sp, lineHeight = 27.sp),
    )
}

val LocalCompact = staticCompositionLocalOf { false }

/** Provides the terminal layout to everything inside, with the smaller big-number type. */
@Composable
fun CompactScope(compact: Boolean, content: @Composable () -> Unit) {
    if (!compact) { CompositionLocalProvider(LocalCompact provides false, content = content); return }
    MaterialTheme(colorScheme = MaterialTheme.colorScheme, typography = Compact.type(MaterialTheme.typography), shapes = MaterialTheme.shapes) {
        CompositionLocalProvider(LocalCompact provides true, content = content)
    }
}
