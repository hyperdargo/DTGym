package com.gym.app.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.data.BodySummary
import com.gym.app.data.WeightLog
import com.gym.app.ui.components.Load
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.Section
import com.gym.app.ui.components.StatTile
import com.gym.app.ui.components.fmtKg
import com.gym.app.ui.components.rememberLoad
import kotlinx.coroutines.launch
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters
import kotlin.math.roundToInt

data class WeekRow(val weekOf: String, val avgKg: Double, val entries: Int, val deltaKg: Double?)

/** Pure: daily logs → weekly averages (weeks start Sunday), newest first. Same as the website. */
fun weeklyRows(logs: List<WeightLog>): List<WeekRow> {
    val byWeek = logs.groupBy { LocalDate.parse(it.date).with(TemporalAdjusters.previousOrSame(DayOfWeek.SUNDAY)).toString() }.toSortedMap()
    val round1 = { x: Double -> (x * 10).roundToInt() / 10.0 }
    val weeks = byWeek.map { (k, v) -> k to (round1(v.map { it.weightKg }.average()) to v.size) }
    return weeks.mapIndexed { i, (k, p) -> WeekRow(k, p.first, p.second, if (i == 0) null else round1(p.first - weeks[i - 1].second.first)) }.reversed()
}

@Composable
fun ProgressScreen(api: ApiClient) {
    val week = rememberLoad { runCatching { api.weekProgress() }.getOrNull() }
    val body = rememberLoad { api.body() }
    var current by remember { mutableStateOf<BodySummary?>(null) }
    var kg by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 96.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Progress", style = MaterialTheme.typography.headlineMedium)
        (week.state as? Load.Ready)?.value?.let { w ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatTile("${w.sessions}/${w.planned}", "workouts this week", Modifier.weight(1f))
                StatTile(fmtKg(w.volumeKg), "volume", Modifier.weight(1f), "kg")
            }
        }
        LoadView(body.state) { loaded ->
            val b = current ?: loaded
            if (!b.consent) {
                Section("Body weight") {
                    Text("Track your weight by day or by week and see how far you've come. It's off until you turn it on, and you can delete it any time on the website's Health page.")
                    Button(enabled = !busy, onClick = {
                        busy = true
                        scope.launch { runCatching { api.setBodyTracking(true) }.onSuccess { current = it }.onFailure { error = it.message }; busy = false }
                    }) { Text("Turn on weight tracking") }
                }
            } else {
                Section("Body weight") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        StatTile(b.logs.lastOrNull()?.let { fmtKg(it.weightKg) } ?: "—", "latest", Modifier.weight(1f), "kg")
                        StatTile(b.changeKg?.let { (if (it > 0) "+" else "") + fmtKg(it) } ?: "—", "since start", Modifier.weight(1f), "kg")
                    }
                    b.trendKgPerWeek?.let { Text("Recent trend: ${if (it > 0) "+" else ""}${fmtKg(it)} kg per week", style = MaterialTheme.typography.bodySmall) }
                    b.bmi?.let { Text("BMI $it", style = MaterialTheme.typography.bodySmall) }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(kg, { kg = it.take(6) }, Modifier.width(120.dp), label = { Text("kg") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                        Button(enabled = !busy, onClick = {
                            val n = kg.toDoubleOrNull()
                            if (n == null || n < 25 || n > 350) { error = "Enter a weight between 25 and 350 kg."; return@Button }
                            busy = true
                            scope.launch {
                                runCatching { api.logDailyWeight(n) }.onSuccess { current = it; kg = ""; error = null }.onFailure { error = it.message }
                                busy = false
                            }
                        }) { Text("Log today") }
                    }
                    Text("Log daily or once a week. Logging again today replaces today's entry.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    WeightChart(b.logs)
                    val rows = weeklyRows(b.logs)
                    if (rows.isNotEmpty()) {
                        Row { listOf("Week of", "Average", "Change").forEach { Text(it, Modifier.weight(1f), style = MaterialTheme.typography.labelMedium) } }
                        rows.take(12).forEach { r ->
                            Row {
                                Text(r.weekOf, Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                                Text("${fmtKg(r.avgKg)} kg", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                                Text(r.deltaKg?.let { (if (it > 0) "+" else "") + fmtKg(it) + " kg" } ?: "—", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                    Text(b.careNote, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    }
}

@Composable
private fun WeightChart(logs: List<WeightLog>) {
    if (logs.size < 2) { Text("Log on two different days to see a chart.", style = MaterialTheme.typography.bodySmall); return }
    val color = MaterialTheme.colorScheme.primary
    val grid = MaterialTheme.colorScheme.outlineVariant
    val ys = logs.map { it.weightKg }
    val lo = ys.min() - 1; val hi = ys.max() + 1
    Canvas(Modifier.fillMaxWidth().height(140.dp).semantics { contentDescription = "Weight from ${fmtKg(ys.first())} to ${fmtKg(ys.last())} kg" }) {
        val step = size.width / (logs.size - 1)
        val y = { v: Double -> (size.height - ((v - lo) / (hi - lo)) * size.height).toFloat() }
        drawLine(grid, Offset(0f, size.height), Offset(size.width, size.height), 2f)
        val path = Path()
        ys.forEachIndexed { i, v -> if (i == 0) path.moveTo(0f, y(v)) else path.lineTo(i * step, y(v)) }
        drawPath(path, color, style = Stroke(width = 5f))
        ys.forEachIndexed { i, v -> drawCircle(color, 7f, Offset(i * step, y(v))) }
    }
    Row { Text(logs.first().date, Modifier.weight(1f), style = MaterialTheme.typography.labelSmall); Text(logs.last().date, style = MaterialTheme.typography.labelSmall) }
}
