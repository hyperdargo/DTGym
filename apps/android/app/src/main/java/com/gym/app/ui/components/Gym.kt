package com.gym.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Muscle-group symbol and tint, the same set the website uses. */
data class GroupStyle(val symbol: String, val label: String, val tint: Color)

private val GROUPS = mapOf(
    "chest" to GroupStyle("🏋️", "Chest", Color(0xFFE5484D)),
    "back" to GroupStyle("🚣", "Back", Color(0xFF3E63DD)),
    "shoulders" to GroupStyle("🙆", "Shoulders", Color(0xFFF76B15)),
    "biceps" to GroupStyle("💪", "Biceps", Color(0xFF8E4EC6)),
    "triceps" to GroupStyle("🦾", "Triceps", Color(0xFF8E4EC6)),
    "legs" to GroupStyle("🦵", "Legs", Color(0xFF30A46C)),
    "core" to GroupStyle("🧘", "Core", Color(0xFFFFC53D)),
    "cardio" to GroupStyle("🏃", "Cardio", Color(0xFF12A594)),
)

val GROUP_ORDER = listOf("chest", "back", "shoulders", "biceps", "triceps", "legs", "core", "cardio")

fun groupStyle(group: String): GroupStyle = GROUPS[group] ?: GroupStyle("🏅", group.replaceFirstChar { it.uppercase() }, Color(0xFF888888))

/** Best-guess group from a day title like "Chest & Triceps", for week cards. */
fun groupOfTitle(title: String?): String? {
    val t = title?.lowercase() ?: return null
    return GROUP_ORDER.firstOrNull { t.contains(it) } ?: when {
        t.contains("abs") -> "core"
        t.contains("arm") -> "biceps"
        t.contains("leg") || t.contains("glute") -> "legs"
        else -> null
    }
}

@Composable
fun GroupBadge(group: String, size: Dp = 36.dp) {
    val g = groupStyle(group)
    Box(
        Modifier.size(size).background(g.tint.copy(alpha = 0.18f), RoundedCornerShape(size / 3.4f)).semantics { contentDescription = g.label },
        contentAlignment = Alignment.Center,
    ) { Text(g.symbol, fontSize = (size.value * 0.5f).sp) }
}

val GOALS = listOf("strength" to "Strength", "muscle" to "Muscle", "fat_loss" to "Fat loss", "endurance" to "Endurance", "fitness" to "Fitness")

@Composable
fun Boxes(value: Int, box: Dp = 14.dp) {
    val on = MaterialTheme.colorScheme.primary
    val off = MaterialTheme.colorScheme.surfaceVariant
    Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) {
        (1..5).forEach { n ->
            Box(Modifier.size(box).background(if (n <= value) on else off, RoundedCornerShape(3.dp)).border(1.dp, if (n <= value) on else MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(3.dp)))
        }
    }
}

/** Five rows, one per goal, each 1-5 filled boxes. */
@Composable
fun GoalBoxes(ratings: Map<String, Int>) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        GOALS.forEach { (key, label) ->
            val v = ratings[key] ?: 0
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.semantics { contentDescription = "$label: $v of 5" }) {
                Text(label, style = MaterialTheme.typography.bodySmall, modifier = Modifier.width(84.dp))
                Boxes(v)
            }
        }
    }
}

@Composable
fun StatTile(value: String, label: String, modifier: Modifier = Modifier, unit: String? = null) {
    Card(modifier, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
        Column(Modifier.padding(14.dp)) {
            Row(verticalAlignment = Alignment.Bottom) {
                Text(value, style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Black)
                if (unit != null) Text(" $unit", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(bottom = 4.dp))
            }
            Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
fun Pill(text: String, color: Color = MaterialTheme.colorScheme.primary) {
    Text(
        text, style = MaterialTheme.typography.labelSmall, color = color,
        modifier = Modifier.background(color.copy(alpha = 0.14f), RoundedCornerShape(6.dp)).padding(horizontal = 8.dp, vertical = 3.dp),
    )
}

fun fmtKg(kg: Double): String = if (kg % 1.0 == 0.0) kg.toInt().toString() else "%.1f".format(kg)
