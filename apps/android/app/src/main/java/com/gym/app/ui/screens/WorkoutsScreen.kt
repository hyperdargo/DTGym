package com.gym.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.gym.app.GymApplication
import com.gym.app.data.Calories
import com.gym.app.data.Exercise
import com.gym.app.data.Suggestion
import com.gym.app.data.Suggestions
import com.gym.app.data.TodayWorkout
import com.gym.app.data.WeekView
import com.gym.app.ui.AppState
import com.gym.app.ui.components.GroupBadge
import com.gym.app.ui.components.Load
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.Pill
import com.gym.app.ui.components.Section
import com.gym.app.ui.components.StatTile
import com.gym.app.ui.components.fmtKg
import com.gym.app.ui.components.groupOfTitle
import com.gym.app.ui.components.rememberLoad
import kotlinx.coroutines.launch

private val ACTION_LABEL = mapOf("start" to "New", "increase" to "▲ Go up", "hold" to "■ Hold", "deload" to "▼ Back off", "more_reps" to "+ Reps")

/** Today's workout with set logging, then the whole week. */
@Composable
fun WorkoutsScreen(app: GymApplication, state: AppState, onOpenExercise: (String) -> Unit, onEditWeek: () -> Unit, onSetup: () -> Unit) {
    val today = rememberLoad { app.api.today() }
    val exercises = rememberLoad { app.api.exercises() }
    val week = rememberLoad { app.api.week() }
    val suggestions = rememberLoad { runCatching { app.api.suggestions() }.getOrNull() }
    val lookup = (exercises.state as? Load.Ready)?.value.orEmpty().associateBy { it.id }
    val sug = (suggestions.state as? Load.Ready)?.value
    val scope = rememberCoroutineScope()
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var pain by remember { mutableStateOf(false) }

    fun start(t: TodayWorkout) {
        busy = true
        scope.launch {
            runCatching { app.api.startWorkout() }
                .onSuccess { s ->
                    state.session = s
                    state.summary = null
                    state.drafts = t.exercises.associate { e ->
                        val hint = sug?.items?.firstOrNull { it.exerciseId == e.exerciseId }
                        e.exerciseId to ((hint?.weightKg ?: e.targetWeightKg)?.let(::fmtKg).orEmpty() to (hint?.reps ?: e.reps).toString())
                    }
                    error = null
                }
                .onFailure { error = it.message }
            busy = false
        }
    }

    fun log(exerciseId: String) {
        val s = state.session ?: return
        val (kgText, repsText) = state.drafts[exerciseId] ?: ("" to "")
        val kg = kgText.ifBlank { "0" }.toDoubleOrNull()
        val reps = repsText.toIntOrNull()
        if (kg == null || kg < 0 || reps == null || reps <= 0) { error = "Enter weight (0 for bodyweight) and reps."; return }
        busy = true
        scope.launch {
            runCatching { app.api.logSet(s.id, exerciseId, kg, reps) }.onSuccess { state.session = it; error = null }.onFailure { error = it.message }
            busy = false
        }
    }

    fun finish() {
        val s = state.session ?: return
        busy = true
        scope.launch {
            runCatching { app.api.finishWorkout(s.id, pain) }
                .onSuccess { state.summary = it; state.session = null; pain = false; suggestions.reload() }
                .onFailure { error = it.message }
            busy = false
        }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 96.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Workouts", style = MaterialTheme.typography.headlineMedium)
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }

        state.summary?.let { sum ->
            Section("Workout complete") {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StatTile("${sum.totalSets}", "sets", Modifier.weight(1f))
                    StatTile(fmtKg(sum.volumeKg), "volume", Modifier.weight(1f), "kg")
                    StatTile("~${sum.kcal ?: 0}", "est. kcal", Modifier.weight(1f))
                }
                sum.improvements.forEach { Text("▲ $it") }
                sum.message?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
                OutlinedButton(onClick = { state.summary = null }) { Text("Done") }
            }
        }

        LoadView(today.state) { t ->
            val session = state.session
            if (t.done.isNotEmpty() && session == null) {
                // Today is finished: no new logs. Changes go through the coach ("reset today").
                t.done.forEach { d ->
                    Section("✓ Done today: ${d.title}") {
                        Text("${d.sets} sets · ~${d.kcal} kcal", style = MaterialTheme.typography.titleSmall)
                        if (d.exercises.isNotEmpty()) Text(d.exercises.joinToString(", "), style = MaterialTheme.typography.bodySmall)
                    }
                }
                t.tomorrow?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
                Text("Today is done. To change what's saved, ask the AI coach to reset today.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            } else if (t.exercises.isEmpty() && session == null) {
                Section(if (t.planName == null) "No plan yet" else "${t.dayName}: rest day") {
                    Text(if (t.planName == null) "Build your routine below, or ask the coach." else "Recovery counts too. Light walking or mobility is a good option.")
                    OutlinedButton(enabled = !busy, onClick = { start(t) }) { Text("Log a free workout") }
                }
            } else {
                val bodyKg = sug?.bodyKg ?: Calories.DEFAULT_BODY_KG
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh)) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            groupOfTitle(t.title)?.let { GroupBadge(it, 40.dp) }
                            Column(Modifier.weight(1f)) {
                                Text(t.title ?: "Free workout", style = MaterialTheme.typography.titleLarge)
                                Text(t.dayName + (t.planName?.let { " · $it" } ?: ""), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            if (session != null) Pill("~${Calories.session(session.sets, bodyKg)} kcal")
                        }
                        if (t.swapped) Text("Your pick for today via the coach.", style = MaterialTheme.typography.bodySmall)
                        if (session == null) Button(enabled = !busy, onClick = { start(t) }, modifier = Modifier.fillMaxWidth()) { Text("Start workout") }
                        t.exercises.forEach { e ->
                            ExerciseLogCard(
                                exercise = lookup[e.exerciseId], exerciseId = e.exerciseId, sets = e.sets, reps = e.reps, targetKg = e.targetWeightKg,
                                hint = sug?.items?.firstOrNull { it.exerciseId == e.exerciseId }, state = state, bodyKg = bodyKg, busy = busy,
                                onLog = { log(e.exerciseId) }, onOpen = { onOpenExercise(e.exerciseId) },
                            )
                        }
                        if (session != null) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(pain, { pain = it })
                                Text("I felt pain during this workout", style = MaterialTheme.typography.bodySmall)
                            }
                            Button(enabled = !busy, onClick = ::finish, modifier = Modifier.fillMaxWidth()) { Text("Finish workout") }
                        }
                    }
                }
            }
        }

        if (state.session == null) {
            LoadView(week.state) { w -> WeekSection(w, onEditWeek, onSetup) }
            sug?.let { OtherSuggestions(it, lookup) }
        }
    }
}

@Composable
private fun ExerciseLogCard(
    exercise: Exercise?, exerciseId: String, sets: Int, reps: Int, targetKg: Double?, hint: Suggestion?,
    state: AppState, bodyKg: Double, busy: Boolean, onLog: () -> Unit, onOpen: () -> Unit,
) {
    val done = state.session?.sets?.filter { it.exerciseId == exerciseId }.orEmpty()
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.clickable(onClick = onOpen)) {
                exercise?.let { GroupBadge(it.muscleGroup, 30.dp) }
                Column(Modifier.weight(1f)) {
                    Text(exercise?.name ?: "Exercise", fontWeight = FontWeight.Bold)
                    Text("${done.size}/$sets sets · target $reps reps" + (targetKg?.let { " @ ${fmtKg(it)} kg" } ?: ""), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            hint?.let {
                Text(
                    "${ACTION_LABEL[it.action] ?: ""}${it.weightKg?.let { kg -> " · ${fmtKg(kg)} kg" } ?: ""} × ${it.reps} — ${it.reason}",
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary,
                )
            }
            if (done.isNotEmpty()) Text(done.joinToString(" · ") { "${fmtKg(it.weightKg)}×${it.reps} (~${Calories.perSet(it.weightKg, it.reps, bodyKg)} kcal)" }, style = MaterialTheme.typography.bodySmall)
            if (state.session != null) {
                val (kg, r) = state.drafts[exerciseId] ?: ("" to reps.toString())
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(kg, { state.drafts = state.drafts + (exerciseId to (it.take(6) to r)) }, Modifier.width(84.dp), label = { Text("kg") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                    OutlinedTextField(r, { state.drafts = state.drafts + (exerciseId to (kg to it.take(3))) }, Modifier.width(76.dp), label = { Text("reps") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                    Button(enabled = !busy, onClick = onLog) { Text("+ Set") }
                }
                val preview = r.toIntOrNull()?.takeIf { it > 0 }?.let { Calories.perSet(kg.toDoubleOrNull() ?: 0.0, it, bodyKg) }
                preview?.let { Text("~$it kcal per set", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
            }
        }
    }
}

@Composable
private fun WeekSection(w: WeekView, onEditWeek: () -> Unit, onSetup: () -> Unit) {
    Section("Your week" + (w.planName?.let { " · $it" } ?: "")) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = onEditWeek) { Text("✎ Edit days") }
            OutlinedButton(onClick = onSetup) { Text("Build from questions") }
        }
        if (w.planId == null) Text("No routine yet. Edit the days yourself, answer a few questions, or tell the coach your split.")
        w.days.forEach { d ->
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
                border = if (d.isToday) BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary) else null,
            ) {
                Row(Modifier.padding(12.dp).fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    val g = groupOfTitle(d.title)
                    if (g != null) GroupBadge(g, 30.dp) else Text("😴", Modifier.width(30.dp))
                    Column(Modifier.weight(1f)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(d.dayName.take(3), fontWeight = FontWeight.Bold)
                            Text(d.title ?: "Rest", color = if (d.title == null) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface)
                            if (d.isToday) Pill("Today")
                        }
                        d.exercises.forEach { e ->
                            Text("${e.name} — ${e.sets}×${e.reps}" + (e.targetWeightKg?.let { " @ ${fmtKg(it)} kg" } ?: ""), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun OtherSuggestions(s: Suggestions, lookup: Map<String, Exercise>) {
    val others = s.items.filterNot { it.today }.take(6)
    if (others.isEmpty()) return
    Section("Next time · from your last 30 days") {
        others.forEach { x ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                lookup[x.exerciseId]?.let { GroupBadge(it.muscleGroup, 28.dp) }
                Column(Modifier.weight(1f)) {
                    Text(x.name, fontWeight = FontWeight.Bold)
                    Text(x.reason, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Text((x.weightKg?.let { "${fmtKg(it)} kg " } ?: "") + "${x.sets}×${x.reps}", style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}
