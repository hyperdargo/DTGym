package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.data.FoodDay
import com.gym.app.data.FoodMath
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.Section
import com.gym.app.ui.components.StatTile
import com.gym.app.ui.components.rememberLoad
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.format.DateTimeFormatter

private val DAY_LABEL = DateTimeFormatter.ofPattern("EEE d MMM")

@Composable
fun FoodScreen(api: ApiClient) {
    var date by rememberSaveable { mutableStateOf<String?>(null) }
    val load = rememberLoad(date) { api.foodDay(date) }
    var current by remember { mutableStateOf<FoodDay?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var confirmOff by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    fun run(block: suspend () -> FoodDay) {
        busy = true
        scope.launch { runCatching { block() }.onSuccess { current = it; error = null }.onFailure { error = it.message }; busy = false }
    }
    fun go(to: String) { current = null; date = to }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 96.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Food", style = MaterialTheme.typography.headlineMedium)
        LoadView(load.state) { loaded ->
            val d = current?.takeIf { date == null || it.date == date } ?: loaded
            if (!d.consent) {
                Section("Food logging is off") {
                    Text("Log meals with their calories and see what you ate against a daily estimate, with your workouts added back. It stays off until you turn it on.")
                    Text(d.careNote, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Button(enabled = !busy, onClick = { run { api.setFoodLogging(true) } }) { Text("Turn on food logging") }
                }
                return@LoadView
            }
            DayPicker(d, ::go)
            Totals(d)
            AddFoodSection(busy) { name, kcal, meal -> run { api.addFood(name, kcal, meal, d.date) } }
            MealsSection(d, busy) { id -> run { api.removeFood(id) } }
            TargetSection(d) { confirmOff = true }
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    }

    if (confirmOff) {
        AlertDialog(
            onDismissRequest = { confirmOff = false },
            title = { Text("Turn off food logging?") },
            text = { Text("This deletes every food entry.") },
            confirmButton = { TextButton(onClick = { confirmOff = false; run { api.setFoodLogging(false) } }) { Text("Turn off and delete") } },
            dismissButton = { TextButton(onClick = { confirmOff = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun DayPicker(d: FoodDay, go: (String) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        TextButton(enabled = FoodMath.canStep(d.date, -1, d.today), onClick = { go(LocalDate.parse(d.date).minusDays(1).toString()) }) { Text("‹ Prev") }
        Text(if (d.date == d.today) "Today" else LocalDate.parse(d.date).format(DAY_LABEL), style = MaterialTheme.typography.titleMedium)
        TextButton(enabled = FoodMath.canStep(d.date, 1, d.today), onClick = { go(LocalDate.parse(d.date).plusDays(1).toString()) }) { Text("Next ›") }
        if (d.date != d.today) TextButton(onClick = { go(d.today) }) { Text("Today") }
    }
}

@Composable
private fun Totals(d: FoodDay) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        StatTile("${d.eatenKcal}", "eaten", Modifier.weight(1f), "kcal")
        StatTile("${d.burnedKcal}", if (d.workouts == 1) "burned · 1 workout" else "burned · ${d.workouts} workouts", Modifier.weight(1f), "kcal")
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        StatTile(d.target?.kcal?.toString() ?: "—", "target", Modifier.weight(1f), d.target?.let { "kcal" })
        val left = d.remainingKcal
        StatTile(left?.let { "${kotlin.math.abs(it)}" } ?: "—", if (left != null && left < 0) "over" else "remaining", Modifier.weight(1f), left?.let { "kcal" })
    }
    FoodMath.progress(d.eatenKcal, d.target?.kcal, d.burnedKcal)?.let { p ->
        LinearProgressIndicator(
            progress = { (p / 100f).coerceIn(0f, 1f) },
            modifier = Modifier.fillMaxWidth().height(10.dp),
            color = if (p > 100) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.primary,
        )
    }
}

@Composable
private fun AddFoodSection(busy: Boolean, onAdd: (String, Int, String) -> Unit) {
    var meal by rememberSaveable { mutableStateOf("breakfast") }
    var name by rememberSaveable { mutableStateOf("") }
    var kcal by rememberSaveable { mutableStateOf("") }
    var err by remember { mutableStateOf<String?>(null) }
    Section("Add food") {
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            FoodMath.MEALS.forEach { m -> FilterChip(selected = meal == m, onClick = { meal = m }, label = { Text(FoodMath.LABELS[m] ?: m) }) }
        }
        OutlinedTextField(name, { name = it.take(80) }, Modifier.fillMaxWidth(), label = { Text("Food, e.g. Rice and dal") }, singleLine = true)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(kcal, { kcal = it.filter(Char::isDigit).take(4) }, Modifier.width(130.dp), label = { Text("kcal") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
            Button(enabled = !busy, onClick = {
                err = FoodMath.validate(name, kcal)
                if (err == null) { onAdd(name.trim(), kcal.toInt(), meal); name = ""; kcal = "" }
            }) { Text("Add") }
        }
        err?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
    }
}

@Composable
private fun MealsSection(d: FoodDay, busy: Boolean, onRemove: (String) -> Unit) {
    Section("Meals") {
        val filled = d.meals.filter { it.items.isNotEmpty() }
        if (filled.isEmpty()) Text("Nothing logged for this day yet.", color = MaterialTheme.colorScheme.onSurfaceVariant)
        filled.forEach { m ->
            Row(Modifier.fillMaxWidth()) {
                Text(FoodMath.LABELS[m.meal] ?: m.meal, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                Text("${m.kcal} kcal", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            m.items.forEach { f ->
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(f.name, Modifier.weight(1f))
                    Text("${f.kcal} kcal")
                    TextButton(enabled = !busy, onClick = { onRemove(f.id) }) { Text("Remove") }
                }
            }
            HorizontalDivider()
        }
    }
}

@Composable
private fun TargetSection(d: FoodDay, onOff: () -> Unit) {
    Section("Your target") {
        val muted = MaterialTheme.colorScheme.onSurfaceVariant
        when {
            d.target != null -> Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Estimate", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                d.target.basis.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall, color = muted) }
            }
            d.targetNote != null -> Text(d.targetNote, color = muted)
            else -> Text("For a daily estimate, add ${d.missing.joinToString(", ")} on the website's Health page. You can log food without it.", color = muted)
        }
        Text(d.careNote, style = MaterialTheme.typography.bodySmall, color = muted)
        TextButton(onClick = onOff) { Text("Turn off food logging") }
    }
}
