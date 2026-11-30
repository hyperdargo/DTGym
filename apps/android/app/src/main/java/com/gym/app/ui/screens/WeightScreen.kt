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
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.data.BodySummary
import com.gym.app.data.StatsMath
import com.gym.app.data.WeightLog
import com.gym.app.ui.components.LineChart
import com.gym.app.ui.components.LinePoint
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

/** Pure: where a BMI sits on the 15–40 scale, 0..1. */
fun bmiFraction(bmi: Double): Float = ((bmi.coerceIn(15.0, 40.0) - 15.0) / 25.0).toFloat()

private fun signed(x: Double) = (if (x > 0) "+" else "") + fmtKg(x)

@Composable
fun WeightScreen(api: ApiClient) {
    val body = rememberLoad { api.body() }
    var current by remember { mutableStateOf<BodySummary?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    fun run(block: suspend () -> BodySummary) {
        busy = true
        scope.launch { runCatching { block() }.onSuccess { current = it; error = null }.onFailure { error = it.message }; busy = false }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 96.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Weight", style = MaterialTheme.typography.headlineMedium)
        LoadView(body.state) { loaded ->
            val b = current ?: loaded
            if (!b.consent) {
                Section("Body weight") {
                    Text("Track your weight and BMI and see how far you've come. It's off until you turn it on, and you can delete it any time on the website's Health page.")
                    Button(enabled = !busy, onClick = { run { api.setBodyTracking(true) } }) { Text("Turn on weight tracking") }
                }
                return@LoadView
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatTile(b.logs.lastOrNull()?.let { fmtKg(it.weightKg) } ?: "—", "current", Modifier.weight(1f), "kg")
                StatTile(b.changeKg?.takeIf { b.logs.size > 1 }?.let { signed(it) } ?: "—", "change", Modifier.weight(1f), "kg")
                StatTile(b.bmiValue?.let { fmtKg(it) } ?: "—", b.bmiCategory ?: "BMI", Modifier.weight(1f))
            }
            BmiSection(b, busy) { cm -> run { api.setHeight(cm) } }
            LogSection(b, busy) { kg -> run { api.logDailyWeight(kg) } }
            if (b.logs.isNotEmpty()) RecentSection(b.logs)
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    }
}

@Composable
private fun BmiSection(b: BodySummary, busy: Boolean, onHeight: (Double) -> Unit) {
    var editing by remember { mutableStateOf(false) }
    var cm by remember { mutableStateOf("") }
    var err by remember { mutableStateOf<String?>(null) }
    Section("BMI") {
        val value = b.bmiValue
        if (value == null || editing) {
            Text(if (b.logs.isEmpty()) "Add your height and log your weight to see your BMI." else "Add your height once and your BMI updates every time you log your weight.")
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(cm, { cm = it.take(5) }, Modifier.width(130.dp), label = { Text("Height cm") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                Button(enabled = !busy, onClick = {
                    val n = cm.toDoubleOrNull()
                    if (n == null || n < 100 || n > 250) { err = "Enter your height in cm (100–250)."; return@Button }
                    err = null; editing = false; cm = ""; onHeight(n)
                }) { Text("Save") }
            }
            err?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
        } else {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                Text(fmtKg(value), style = MaterialTheme.typography.displayMedium, fontWeight = FontWeight.Medium)
                Column {
                    Text(b.bmiCategory.orEmpty(), style = MaterialTheme.typography.titleMedium)
                    Text("${b.logs.lastOrNull()?.let { fmtKg(it.weightKg) } ?: "—"} kg · ${b.heightCm?.let { fmtKg(it) } ?: "—"} cm", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            BmiScale(value, b.bmiCategory.orEmpty())
            TextButton(onClick = { editing = true }) { Text("Change height") }
            if (b.bmiNote.isNotBlank()) Text(b.bmiNote, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun BmiScale(value: Double, category: String) {
    val surface = MaterialTheme.colorScheme.surfaceVariant
    val bands = listOf(
        18.5 to lerp(surface, Color(0xFF5F86A8), 0.55f),
        25.0 to lerp(surface, Color(0xFF3FA66F), 0.55f),
        30.0 to lerp(surface, Color(0xFFD99A3A), 0.55f),
        40.0 to lerp(surface, Color(0xFFD9584C), 0.55f),
    )
    val marker = MaterialTheme.colorScheme.onSurface
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Canvas(Modifier.fillMaxWidth().height(22.dp).semantics { contentDescription = "BMI ${fmtKg(value)}, $category. Healthy range is 18.5 to 25." }) {
            var from = 15.0
            val gap = 2.dp.toPx()
            bands.forEach { (to, color) ->
                val x0 = size.width * ((from - 15) / 25).toFloat()
                val x1 = size.width * ((to - 15) / 25).toFloat()
                drawRoundRect(color, Offset(x0, 0f), Size(x1 - x0 - gap, size.height), CornerRadius(6.dp.toPx()))
                from = to
            }
            val x = size.width * bmiFraction(value)
            drawRoundRect(marker, Offset(x - 2.dp.toPx(), -3.dp.toPx()), Size(4.dp.toPx(), size.height + 6.dp.toPx()), CornerRadius(2.dp.toPx()))
        }
        Row(Modifier.fillMaxWidth()) {
            listOf("Under", "Healthy", "Over", "Obese").zip(listOf(3.5f, 6.5f, 5f, 10f)).forEach { (label, w) ->
                Text(label, Modifier.weight(w), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun LogSection(b: BodySummary, busy: Boolean, onLog: (Double) -> Unit) {
    var kg by remember { mutableStateOf("") }
    var err by remember { mutableStateOf<String?>(null) }
    Section("Log today's weight") {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(kg, { kg = it.take(6) }, Modifier.width(120.dp), label = { Text("kg") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
            Button(enabled = !busy, onClick = {
                val n = kg.toDoubleOrNull()
                if (n == null || n < 25 || n > 350) { err = "Enter a weight between 25 and 350 kg."; return@Button }
                err = null; kg = ""; onLog(n)
            }) { Text("Save") }
        }
        err?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
        Text("Log daily or once a week. Logging again today replaces today's entry.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        b.trendKgPerWeek?.let { Text("Recent trend: ${signed(it)} kg per week", style = MaterialTheme.typography.bodySmall) }
        if (b.logs.size > 1) LineChart(b.logs.map { LinePoint(StatsMath.shortDate(it.date), it.weightKg) }, "kg", "Body weight")
        val rows = weeklyRows(b.logs)
        if (rows.isNotEmpty()) {
            Row { listOf("Week of", "Average", "Change").forEach { Text(it, Modifier.weight(1f), style = MaterialTheme.typography.labelMedium) } }
            rows.take(8).forEach { r ->
                Row {
                    Text(r.weekOf, Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                    Text("${fmtKg(r.avgKg)} kg", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                    Text(r.deltaKg?.let { signed(it) + " kg" } ?: "—", Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        Text(b.careNote, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun RecentSection(logs: List<WeightLog>) {
    Section("Recent entries") {
        val recent = logs.takeLast(10).reversed()
        recent.forEachIndexed { i, l ->
            val prev = recent.getOrNull(i + 1)
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                Text(StatsMath.shortDate(l.date), Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                prev?.let { p ->
                    val d = ((l.weightKg - p.weightKg) * 10).roundToInt() / 10.0
                    if (d != 0.0) Text(signed(d), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(end = 10.dp))
                }
                Text("${fmtKg(l.weightKg)} kg", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
            }
            if (i < recent.lastIndex) HorizontalDivider()
        }
    }
}
