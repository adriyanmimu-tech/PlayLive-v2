package com.example.ui.theme

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

// Deep Pitch-Black Background + Crystal-Clear Mirror Glassmorphism Palette
val NavyDark = Color(0xFF010206)           // Deep pitch-black background so black shines through clearly
val NavySurface = Color(0x08FFFFFF)        // Ultra-sheer glass (rgba(255, 255, 255, 0.03))
val NavySurfaceVariant = Color(0x0DFFFFFF) // rgba(255, 255, 255, 0.05)
val NavyBorder = Color(0x24FFFFFF)         // rgba(255, 255, 255, 0.14)
val NavyCard = Color(0x08FFFFFF)           // Ultra-transparent glass card

// Crystal-Clear Mirror Glassmorphism Tokens:
// Sheer white overlay so the pitch-black background is clearly visible underneath
val MirrorGlassBg = Color(0x08FFFFFF)      // ~3% white sheer tint
val MirrorGlassBorder = Color(0x26FFFFFF)  // 1px solid rgba(255, 255, 255, 0.15)
val MirrorGlassInsetTop = Color(0x33FFFFFF) // inset 0 1px 0px rgba(255, 255, 255, 0.20)

val GlassWhiteOverlayTop = Color(0x0DFFFFFF)
val GlassWhiteOverlayBottom = Color(0x05FFFFFF)
val GlassWhiteBorderBright = Color(0x33FFFFFF)
val GlassWhiteBorderSubtle = Color(0x22FFFFFF)
val GlassPillSurface = Color(0x0AFFFFFF)

// Option 1 Accent Colors (Electric Cyan + Royal Aurora Violet-Blue)
val CyanAccent = Color(0xFF00E5FF)
val CyanAccentVariant = Color(0xFF00B8D4)
val SkyBlue = Color(0xFF7C4DFF)
val AuroraBlue = Color(0xFF38BDF8)
val LiveRed = Color(0xFFFF2E54)
val LiveGreen = Color(0xFF00F59B)
val GoldYellow = Color(0xFFFFB800)

val TextPrimary = Color(0xFFF8FAFC)
val TextSecondary = Color(0xFFB0BEC5)
val TextTertiary = Color(0xFF78909C)
val TextMuted = Color(0xFF78909C)
val WarningAmber = Color(0xFFF59E0B)

val QualityFHD = Color(0xFF00F59B)
val QualityHD = Color(0xFF00E5FF)
val QualitySD = Color(0xFFFFB800)

/**
 * Crystal-clear Mirror Glassmorphism modifier:
 * Avoids opaque Android elevation shadow fill so the pitch-black background
 * remains 100% crisp and visible underneath the glass skin.
 */
fun Modifier.mirrorGlassCard(
    cornerRadius: Dp = 20.dp,
    isLive: Boolean = false
): Modifier {
    val shape = RoundedCornerShape(cornerRadius)
    return this
        .clip(shape)
        .background(
            brush = Brush.verticalGradient(
                colors = listOf(
                    Color(0x0DFFFFFF), // top sheer reflection (0.05)
                    Color(0x06FFFFFF), // ultra-clear center (0.025)
                    Color(0x04FFFFFF)  // bottom sheer (0.015)
                )
            ),
            shape = shape
        )
        .border(
            width = 1.dp,
            brush = if (isLive) {
                Brush.linearGradient(
                    colors = listOf(
                        Color(0x38FFFFFF),
                        LiveRed.copy(alpha = 0.42f),
                        CyanAccent.copy(alpha = 0.30f),
                        Color(0x22FFFFFF)
                    )
                )
            } else {
                Brush.verticalGradient(
                    colors = listOf(
                        Color(0x33FFFFFF), // inset top 0.20 shine
                        Color(0x24FFFFFF), // 0.14 border
                        Color(0x18FFFFFF)
                    )
                )
            },
            shape = shape
        )
        .drawWithContent {
            drawContent()
            // Top inner 1px specular highlight: inset 0 1px 0px rgba(255, 255, 255, 0.20)
            val strokePx = 1.dp.toPx()
            val insetWidth = (size.width - cornerRadius.toPx() * 1.1f).coerceAtLeast(0f)
            if (insetWidth > 0f) {
                drawLine(
                    brush = Brush.horizontalGradient(
                        colors = listOf(
                            Color.Transparent,
                            MirrorGlassInsetTop,
                            Color(0x42FFFFFF),
                            MirrorGlassInsetTop,
                            Color.Transparent
                        )
                    ),
                    start = Offset((size.width - insetWidth) / 2f, strokePx),
                    end = Offset((size.width + insetWidth) / 2f, strokePx),
                    strokeWidth = strokePx
                )
            }
        }
}
