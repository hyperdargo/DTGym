package com.gym.app.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.automirrored.outlined.TrendingUp
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.DoorFront
import androidx.compose.material.icons.outlined.FitnessCenter
import androidx.compose.material.icons.outlined.LocalFireDepartment
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.MonitorWeight
import androidx.compose.material.icons.outlined.Numbers
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.TrackChanges
import androidx.compose.material.icons.outlined.WaterDrop
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.graphics.vector.ImageVector
import com.gym.app.data.AchievementsInfo
import com.gym.app.data.Badge
import com.gym.app.ui.components.Section
import com.gym.app.ui.components.fmtKg

private data class TierInfo(val key: String, val label: String, val points: Int, val level: Int)
private val TIERS = listOf(
    TierInfo("spark", "Spark", 1, 1),
    TierInfo("forge", "Forge", 2, 2),
    TierInfo("steel", "Steel", 4, 3),
    TierInfo("titan", "Titan", 8, 4),
)

/** Icon keys sent by the server, as line icons. */
fun badgeIcon(key: String): ImageVector = when (key) {
    "visit" -> Icons.Outlined.DoorFront
    "log" -> Icons.AutoMirrored.Outlined.MenuBook
    "scale" -> Icons.Outlined.MonitorWeight
    "water" -> Icons.Outlined.WaterDrop
    "record" -> Icons.AutoMirrored.Outlined.TrendingUp
    "plan" -> Icons.Outlined.CalendarMonth
    "count" -> Icons.Outlined.Numbers
    "streak" -> Icons.Outlined.LocalFireDepartment
    "map" -> Icons.Outlined.Map
    "volume" -> Icons.Outlined.FitnessCenter
    "time" -> Icons.Outlined.Schedule
    else -> Icons.Outlined.TrackChanges
}

/** Signature: a tier drawn as one to four plates loaded on a bar. */
@Composable
private fun Plates(level: Int) {
    val on = MaterialTheme.colorScheme.onSurface
    val off = MaterialTheme.colorScheme.surfaceVariant
    Canvas(Modifier.size(width = 22.dp, height = 16.dp)) {
        val w = 4.dp.toPx(); val gap = 2.dp.toPx()
        listOf(16f, 14f, 12f, 10f).forEachIndexed { i, h ->
            val hp = h.dp.toPx()
            drawRoundRect(if (i < level) on else off, androidx.compose.ui.geometry.Offset(i * (w + gap), (size.height - hp) / 2), Size(w, hp), CornerRadius(2.dp.toPx()))
        }
    }
}

@Composable
private fun Bar(fraction: Float, color: Color) {
    val track = lerp(MaterialTheme.colorScheme.surfaceVariant, color, 0.15f)
    Canvas(Modifier.fillMaxWidth().height(7.dp)) {
        val r = CornerRadius(size.height / 2)
        drawRoundRect(track, cornerRadius = r)
        drawRoundRect(color, size = Size(size.width * fraction.coerceIn(0f, 1f), size.height), cornerRadius = r)
    }
}

@Composable
private fun BadgeRow(b: Badge, highlight: Boolean = false) {
    val accent = MaterialTheme.colorScheme.primary
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val shape = RoundedCornerShape(12.dp)
    Row(
        Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface, shape).border(1.dp, MaterialTheme.colorScheme.outlineVariant, shape).padding(12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top,
    ) {
        Box(
            Modifier.size(36.dp).background(if (b.unlocked) lerp(MaterialTheme.colorScheme.surfaceVariant, accent, 0.14f) else MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(8.dp)),
            contentAlignment = Alignment.Center,
        ) { Icon(badgeIcon(b.icon), contentDescription = null, tint = if (b.unlocked) accent else muted, modifier = Modifier.size(18.dp)) }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(b.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Medium)
                if (b.unlocked) Icon(Icons.Outlined.Check, contentDescription = "Unlocked", tint = Color(0xFF3FA66F), modifier = Modifier.size(14.dp))
            }
            Text(b.desc, style = MaterialTheme.typography.bodySmall, color = muted)
            if (!b.unlocked) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box(Modifier.weight(1f)) { Bar((b.value / b.target).toFloat(), if (highlight) accent else muted) }
                    Text("${fmtCount(b.value)} / ${fmtCount(b.target)}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

/** 10000 → "10,000"; 2.5 → "2.5". */
fun fmtCount(x: Double): String = if (x % 1.0 == 0.0) "%,d".format(x.toLong()) else fmtKg(x)

@Composable
fun AchievementsCard(a: AchievementsInfo) {
    Section("Achievements") {
        Row(verticalAlignment = Alignment.Bottom) {
            Column(Modifier.weight(1f)) {
                Text("Your rank", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                Text(a.rank, style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Medium)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text("${a.points} / ${a.maxPoints} pts", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Medium)
                Text("${a.unlocked} of ${a.total} badges", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        val next = a.nextRankPoints
        Bar(if (next != null && next > 0) a.points.toFloat() / next else 1f, MaterialTheme.colorScheme.primary)
        Text(
            if (next != null) "${next - a.points} pts to ${a.nextRankName}" else "Top rank reached",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        a.items.firstOrNull { it.id == a.nextUp }?.let {
            Text("Closest badge", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(top = 4.dp))
            BadgeRow(it, highlight = true)
        }
        TIERS.forEach { t ->
            val items = a.items.filter { it.tier == t.key }
            if (items.isEmpty()) return@forEach
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
                Plates(t.level)
                Text(t.label, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Medium)
                Text("${t.points} pt${if (t.points > 1) "s" else ""} each · ${items.count { it.unlocked }}/${items.size}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            items.forEach { BadgeRow(it) }
        }
        Text("Ranks: Rookie, Regular at 5 pts, Grinder at 15, Iron at 30, Titan at 55", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
