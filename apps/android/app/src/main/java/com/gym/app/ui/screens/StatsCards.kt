package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.gym.app.data.StatTotals
import com.gym.app.data.StatsMath
import com.gym.app.data.StatsOverview
import com.gym.app.ui.components.ActivityHeatmap
import com.gym.app.ui.components.Bar
import com.gym.app.ui.components.ColumnChart
import com.gym.app.ui.components.Delta
import com.gym.app.ui.components.GroupBadge
import com.gym.app.ui.components.HeatCell
import com.gym.app.ui.components.MeterRow
import com.gym.app.ui.components.Section
import com.gym.app.ui.components.Sparkline
import com.gym.app.ui.components.fmtKg
import com.gym.app.ui.components.groupStyle
import java.time.LocalDate
import kotlin.math.roundToInt

val STAT_RANGES = listOf(4 to "4 weeks", 12 to "12 weeks", 26 to "6 months")

private data class Metric(val label: String, val pick: (StatTotals) -> Double, val format: (Double) -> String)

private val METRICS = listOf(
    Metric("Workouts", { it.sessions.toDouble() }, { it.roundToInt().toString() }),
    Metric("Sets", { it.sets.toDouble() }, { it.roundToInt().toString() }),
    Metric("Volume", { it.volumeKg }, { "${StatsMath.compact(it)} kg" }),
    Metric("Calories", { it.kcal.toDouble() }, { "${StatsMath.compact(it)} kcal" }),
    Metric("Gym time", { it.minutes.toDouble() }, { StatsMath.hours(it.roundToInt()) }),
)

@Composable
private fun Kpi(m: Metric, s: StatsOverview, modifier: Modifier) {
    val now = m.pick(s.totals)
    val before = m.pick(s.previous)
    Card(modifier, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(m.label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(m.format(now), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Black, maxLines = 1)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) { Delta(StatsMath.changePct(now, before), isNew = before == 0.0 && now > 0) }
                Sparkline(s.weekly.map { m.pick(it.totals) })
            }
        }
    }
}

/** Headline numbers for the range, each with its change against the period before and a weekly trend. */
@Composable
fun KpiGrid(s: StatsOverview) {
    METRICS.chunked(2).forEach { row ->
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            row.forEach { Kpi(it, s, Modifier.weight(1f)) }
            if (row.size == 1) Column(Modifier.weight(1f)) {}
        }
    }
    Text("Change compares with the ${s.weeks} weeks before.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
}

@Composable
fun StreakCard(s: StatsOverview, compact: Boolean = false) {
    val levels = StatsMath.heatLevels(s.days.map { d -> if (d.sets > 0) d.sets else if (d.minutes > 0) 1 else 0 })
    val days = if (compact) s.days.takeLast(28) else s.days
    val cells = days.mapIndexed { i, d -> HeatCell(levels[s.days.size - days.size + i], d.restDay) }
    val firstDow = days.firstOrNull()?.let { LocalDate.parse(it.date).dayOfWeek.value % 7 } ?: 0
    val trainingDays = s.days.count { !it.restDay }.coerceAtLeast(1)
    Section("Streak") {
        Row(verticalAlignment = Alignment.Bottom) {
            Text("${s.streak}", fontSize = 56.sp, lineHeight = 56.sp, fontWeight = FontWeight.Black)
            Text(if (s.streak == 1) " day" else " days", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(bottom = 8.dp).weight(1f))
            Column(horizontalAlignment = Alignment.End) {
                Text("best ${s.bestStreak}", style = MaterialTheme.typography.titleSmall)
                Text("${s.activeDays} days trained", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (!compact) Text("${minOf(100, s.activeDays * 100 / trainingDays)}% of training days", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        Text("Rest days in your plan don't break the streak.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (s.streak > 0 && s.streak >= s.bestStreak) Text("This is your best streak yet. Keep it going.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary)
        ActivityHeatmap(cells, firstDow, "Trained on ${cells.count { it.level > 0 }} of ${cells.size} days")
    }
}

@Composable
fun WeeklyCard(s: StatsOverview) {
    var metric by rememberSaveable { mutableStateOf(2) }
    val m = METRICS[metric]
    Section("Week by week") {
        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            items(METRICS.indices.toList()) { i -> FilterChip(selected = metric == i, onClick = { metric = i }, label = { Text(METRICS[i].label) }) }
        }
        val bars = s.weekly.map { w -> Bar(StatsMath.shortDate(w.weekStart), m.pick(w.totals), m.format(m.pick(w.totals))) }
        ColumnChart(bars, "${m.label} per week")
        val avg = s.weekly.map { m.pick(it.totals) }.average().takeIf { !it.isNaN() } ?: 0.0
        Text("Average ${m.format(avg)} a week. Tap a column to see that week.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
fun MuscleCard(s: StatsOverview) {
    if (s.muscles.isEmpty()) return
    val total = s.muscles.sumOf { it.sets }.coerceAtLeast(1)
    val top = s.muscles.maxOf { it.sets }.coerceAtLeast(1)
    Section("Muscle split (sets)") {
        s.muscles.forEach { g ->
            MeterRow(
                label = {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        GroupBadge(g.group, 24.dp)
                        Text(groupStyle(g.group).label, style = MaterialTheme.typography.bodyMedium)
                    }
                },
                fraction = g.sets.toFloat() / top,
                value = "${g.sets} · ${g.sets * 100 / total}%",
            )
        }
    }
}

@Composable
fun RecordsCard(s: StatsOverview) {
    if (s.records.isEmpty()) return
    Section("Personal records") {
        s.records.forEachIndexed { i, r ->
            if (i > 0) HorizontalDivider()
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                GroupBadge(r.muscleGroup, 32.dp)
                Column(Modifier.weight(1f)) {
                    Text(r.name, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("Best ${fmtKg(r.weightKg)} kg × ${r.reps} · ${StatsMath.shortDate(r.date)}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Sparkline(r.trend)
                Column(horizontalAlignment = Alignment.End) {
                    Text("${fmtKg(r.e1rmKg)} kg", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    r.changePct?.let { Delta(it.roundToInt()) }
                }
            }
        }
        Text("Estimated one-rep max from your best set (Epley formula), not a tested lift.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
fun RangeChips(weeks: Int, onPick: (Int) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        STAT_RANGES.forEach { (w, label) -> FilterChip(selected = weeks == w, onClick = { onPick(w) }, label = { Text(label) }) }
    }
}
