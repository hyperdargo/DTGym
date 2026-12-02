package com.gym.app.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight

// Same palette as the website: warm off-black / paper, one orange accent.
private val Accent = Color(0xFFFF5A1F)

private val Dark = darkColorScheme(
    primary = Accent, onPrimary = Color(0xFF1A0A03), primaryContainer = Color(0xFF3A1A0D), onPrimaryContainer = Color(0xFFFFD9C9),
    secondary = Color(0xFFD8B49A), onSecondary = Color(0xFF1A0A03), secondaryContainer = Color(0xFF3A2418), onSecondaryContainer = Color(0xFFFFDCC8),
    tertiary = Color(0xFFE0B65C), tertiaryContainer = Color(0xFF3A2E12), onTertiaryContainer = Color(0xFFFFE6B0),
    background = Color(0xFF0B0B0C), onBackground = Color(0xFFF1ECE4),
    surface = Color(0xFF0B0B0C), onSurface = Color(0xFFF1ECE4),
    surfaceVariant = Color(0xFF202023), onSurfaceVariant = Color(0xFFA7A29A),
    surfaceContainer = Color(0xFF161618), surfaceContainerHigh = Color(0xFF1B1B1E), surfaceContainerLow = Color(0xFF131315),
    surfaceContainerHighest = Color(0xFF202023), surfaceContainerLowest = Color(0xFF0E0E10),
    outline = Color(0xFF3A3A3E), outlineVariant = Color(0xFF2A2A2D),
)

private val Light = lightColorScheme(
    primary = Color(0xFFD9440F), onPrimary = Color.White, primaryContainer = Color(0xFFFFE2D5), onPrimaryContainer = Color(0xFF3A1406),
    secondary = Color(0xFF7A5642), onSecondary = Color.White, secondaryContainer = Color(0xFFFFDCC8), onSecondaryContainer = Color(0xFF2E1406),
    tertiary = Color(0xFF8A6412), tertiaryContainer = Color(0xFFFFE6B0), onTertiaryContainer = Color(0xFF2A1E00),
    background = Color(0xFFF6F2EC), onBackground = Color(0xFF17150F),
    surface = Color(0xFFF6F2EC), onSurface = Color(0xFF17150F),
    surfaceVariant = Color(0xFFEBE5DA), onSurfaceVariant = Color(0xFF6B655B),
    surfaceContainer = Color(0xFFFFFDF9), surfaceContainerHigh = Color(0xFFFBF8F2), surfaceContainerLow = Color(0xFFFFFFFF),
    surfaceContainerHighest = Color(0xFFEBE5DA), surfaceContainerLowest = Color(0xFFFFFFFF),
    outline = Color(0xFFCFC7B9), outlineVariant = Color(0xFFE2DBCF),
)

@Composable
fun GymTheme(content: @Composable () -> Unit) {
    val base = Typography()
    val type = base.copy(
        headlineLarge = base.headlineLarge.copy(fontWeight = FontWeight.Black),
        headlineMedium = base.headlineMedium.copy(fontWeight = FontWeight.Black),
        headlineSmall = base.headlineSmall.copy(fontWeight = FontWeight.ExtraBold),
        titleMedium = base.titleMedium.copy(fontWeight = FontWeight.Bold),
        titleLarge = base.titleLarge.copy(fontWeight = FontWeight.ExtraBold),
    )
    val colors = if (isSystemInDarkTheme()) Dark else Light
    // Screens outside the Scaffold (sign-in, sign-up) need a Surface too, or their text falls back to
    // black and disappears on the dark background.
    MaterialTheme(colorScheme = colors, typography = type) {
        Surface(color = colors.background, contentColor = colors.onBackground, content = content)
    }
}
