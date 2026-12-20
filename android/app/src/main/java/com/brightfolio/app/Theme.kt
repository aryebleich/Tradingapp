package com.brightfolio.app

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/*
 * Brightolio's design system for the app (the website's DESIGN_SYSTEM.md, made for touch):
 * deep "midnight" surfaces, the blue → cyan brand gradient, Inter with tabular figures for every number,
 * large rounded shapes and one meaning per colour: green gain, red loss, violet paper money, red-orange
 * real money (never decoration).
 */

val Inter = FontFamily(
    Font(R.font.inter_regular, FontWeight.Normal),
    Font(R.font.inter_medium, FontWeight.Medium),
    Font(R.font.inter_semibold, FontWeight.SemiBold),
    Font(R.font.inter_bold, FontWeight.Bold),
    Font(R.font.inter_extrabold, FontWeight.ExtraBold),
)

/** The colours that Material's scheme has no slot for. */
@Immutable
data class Palette(
    val dark: Boolean,
    val up: Color,
    val down: Color,
    val warn: Color,
    val paper: Color,
    val live: Color,
    val muted: Color,
    val faint: Color,
    val card: Color,
    val cardHi: Color,
    val stroke: Color,
    val glowA: Color,
    val glowB: Color,
)

val BrandA = Color(0xFF2F6BFF)
val BrandB = Color(0xFF13B5D6)
val BrandGradient = Brush.linearGradient(listOf(BrandA, BrandB))

private val DarkPalette = Palette(
    dark = true,
    up = Color(0xFF2BD982), down = Color(0xFFFF5C6C), warn = Color(0xFFF5B041),
    paper = Color(0xFFB69CFF), live = Color(0xFFFF7B72),
    muted = Color(0xFF94A3C4), faint = Color(0xFF5B6885),
    card = Color(0xFF0F1628), cardHi = Color(0xFF16203A), stroke = Color(0x1FFFFFFF),
    glowA = Color(0x552F6BFF), glowB = Color(0x3313B5D6),
)
private val LightPalette = Palette(
    dark = false,
    up = Color(0xFF0D8A4A), down = Color(0xFFD12F3F), warn = Color(0xFFA25900),
    paper = Color(0xFF6D3FD1), live = Color(0xFFB42318),
    muted = Color(0xFF5A6788), faint = Color(0xFF97A3BD),
    card = Color(0xFFFFFFFF), cardHi = Color(0xFFF0F3FA), stroke = Color(0x14182544),
    glowA = Color(0x332F6BFF), glowB = Color(0x2213B5D6),
)

private val DarkScheme = darkColorScheme(
    primary = Color(0xFF6E9BFF), onPrimary = Color(0xFF04102B), primaryContainer = Color(0xFF1B2D5C), onPrimaryContainer = Color(0xFFDCE6FF),
    secondary = Color(0xFF5FD4EC), onSecondary = Color(0xFF00222B),
    background = Color(0xFF070B16), onBackground = Color(0xFFEAF0FF),
    surface = Color(0xFF0B1120), onSurface = Color(0xFFEAF0FF), surfaceVariant = Color(0xFF16203A), onSurfaceVariant = Color(0xFF94A3C4),
    surfaceContainer = Color(0xFF0F1628), surfaceContainerHigh = Color(0xFF16203A), surfaceContainerHighest = Color(0xFF1D2948),
    surfaceContainerLow = Color(0xFF0B1120), surfaceContainerLowest = Color(0xFF070B16),
    outline = Color(0xFF2A3656), outlineVariant = Color(0xFF1D2948), error = Color(0xFFFF5C6C),
)
private val LightScheme = lightColorScheme(
    primary = Color(0xFF1D4ED8), onPrimary = Color.White, primaryContainer = Color(0xFFDCE6FF), onPrimaryContainer = Color(0xFF0A1F5C),
    secondary = Color(0xFF0E7490), onSecondary = Color.White,
    background = Color(0xFFF5F7FC), onBackground = Color(0xFF0B1220),
    surface = Color(0xFFF5F7FC), onSurface = Color(0xFF0B1220), surfaceVariant = Color(0xFFE9EEF8), onSurfaceVariant = Color(0xFF5A6788),
    surfaceContainer = Color.White, surfaceContainerHigh = Color(0xFFF0F3FA), surfaceContainerHighest = Color(0xFFE6EBF5),
    surfaceContainerLow = Color(0xFFF8FAFE), surfaceContainerLowest = Color.White,
    outline = Color(0xFFD3DAE8), outlineVariant = Color(0xFFE6EBF5), error = Color(0xFFD12F3F),
)

private fun t(size: Int, weight: FontWeight, line: Int, track: Double = 0.0) =
    TextStyle(fontFamily = Inter, fontSize = size.sp, fontWeight = weight, lineHeight = line.sp, letterSpacing = track.sp)

private val AppTypography = Typography(
    displayLarge = t(44, FontWeight.ExtraBold, 50, -1.2),
    displayMedium = t(38, FontWeight.ExtraBold, 44, -1.0),
    displaySmall = t(32, FontWeight.Bold, 38, -0.8),
    headlineLarge = t(28, FontWeight.Bold, 34, -0.6),
    headlineMedium = t(24, FontWeight.Bold, 30, -0.4),
    headlineSmall = t(20, FontWeight.Bold, 26, -0.3),
    titleLarge = t(20, FontWeight.SemiBold, 26, -0.2),
    titleMedium = t(16, FontWeight.SemiBold, 22, -0.1),
    titleSmall = t(14, FontWeight.SemiBold, 20),
    bodyLarge = t(16, FontWeight.Normal, 24),
    bodyMedium = t(14, FontWeight.Normal, 20),
    bodySmall = t(12, FontWeight.Normal, 16),
    labelLarge = t(15, FontWeight.SemiBold, 20),
    labelMedium = t(12, FontWeight.Medium, 16, 0.2),
    labelSmall = t(11, FontWeight.SemiBold, 14, 0.4),
)

/** Every amount and price: Inter with tabular figures, so digits don't jump while they change. */
val Num = TextStyle(fontFamily = Inter, fontFeatureSettings = "tnum")

private val AppShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(18.dp),
    large = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(32.dp),
)

val LocalPalette = staticCompositionLocalOf { DarkPalette }

/** The app's colours, read as `Pal.up`, `Pal.muted` and so on. */
val Pal: Palette
    @Composable get() = LocalPalette.current

enum class ThemeMode { System, Dark, Light }

@Composable
fun BrightolioTheme(mode: ThemeMode = ThemeMode.System, content: @Composable () -> Unit) {
    val dark = when (mode) { ThemeMode.System -> isSystemInDarkTheme(); ThemeMode.Dark -> true; ThemeMode.Light -> false }
    CompositionLocalProvider(LocalPalette provides if (dark) DarkPalette else LightPalette) {
        val scheme = if (dark) DarkScheme else LightScheme
        MaterialTheme(colorScheme = scheme, typography = AppTypography, shapes = AppShapes) {
            // Text and icons outside a Surface take the page's text colour, not black.
            CompositionLocalProvider(LocalContentColor provides scheme.onBackground, content = content)
        }
    }
}
