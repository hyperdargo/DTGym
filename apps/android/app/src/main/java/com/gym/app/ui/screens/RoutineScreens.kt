package com.gym.app.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.data.Exercise
import com.gym.app.data.PlanDayDraft
import com.gym.app.data.PlanExercise
import com.gym.app.data.RoutineAnswers
import com.gym.app.data.RoutineProposal
import com.gym.app.data.WeekView
import com.gym.app.ui.components.GOALS
import com.gym.app.ui.components.GROUP_ORDER
import com.gym.app.ui.components.GroupBadge
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.Section
import com.gym.app.ui.components.fmtKg
import com.gym.app.ui.components.groupStyle
import com.gym.app.ui.components.rememberLoad
import kotlinx.coroutines.launch

private val DAYS = listOf("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")

data class DraftRow(val key: Int, val exerciseId: String, val sets: String, val reps: String, val kg: String)
data class DraftDay(val dayOfWeek: Int, val rest: Boolean, val title: String, val rows: List<DraftRow>)

/** Pure: draft → schedule or the first problem, mirroring the website editor. */
object PlanDraft {
    fun from(week: WeekView, nextKey: () -> Int): List<DraftDay> = week.days.map { d ->
        DraftDay(d.dayOfWeek, d.title == null, d.title.orEmpty(), d.exercises.map { DraftRow(nextKey(), it.exerciseId, it.sets.toString(), it.reps.toString(), it.targetWeightKg?.let(::fmtKg).orEmpty()) })
    }

    fun toSchedule(days: List<DraftDay>, exercises: Map<String, Exercise>): Result<List<PlanDayDraft>> {
        val out = mutableListOf<PlanDayDraft>()
        for (d in days.filterNot { it.rest }) {
            val name = DAYS[d.dayOfWeek]
            if (d.rows.isEmpty()) return Result.failure(IllegalArgumentException("$name: add at least one exercise or mark it as rest."))
            val list = mutableListOf<PlanExercise>()
            for (r in d.rows) {
                if (r.exerciseId !in exercises) return Result.failure(IllegalArgumentException("$name: pick an exercise in every row."))
                val sets = r.sets.toIntOrNull()?.takeIf { it in 1..10 }
                val reps = r.reps.toIntOrNull()?.takeIf { it in 1..50 }
                if (sets == null || reps == null) return Result.failure(IllegalArgumentException("$name: sets must be 1–10 and reps 1–50."))
                val kg = if (r.kg.isBlank()) null else r.kg.toDoubleOrNull()?.takeIf { it in 0.0..1000.0 } ?: return Result.failure(IllegalArgumentException("$name: weight must be 0–1000 kg."))
                list += PlanExercise(r.exerciseId, sets, reps, kg, "")
            }
            val groups = list.map { exercises.getValue(it.exerciseId).muscleGroup }.distinct()
            val title = d.title.trim().ifEmpty { groups.joinToString(" & ") { groupStyle(it).label } }.take(80)
            out += PlanDayDraft(d.dayOfWeek, title, groups.firstOrNull() ?: "general", list)
        }
        return if (out.isEmpty()) Result.failure(IllegalArgumentException("Add at least one training day.")) else Result.success(out)
    }
}

/** Manual editor: rest or workout for each day, with exercises, sets, reps and an optional weight. */
@Composable
fun PlanEditorScreen(api: ApiClient, onDone: () -> Unit) {
    val week = rememberLoad { api.week() }
    val exercises = rememberLoad { api.exercises() }
    LoadView(week.state) { w ->
        LoadView(exercises.state) { list -> PlanEditor(api, w, list, onDone) }
    }
}

@Composable
private fun PlanEditor(api: ApiClient, week: WeekView, exercises: List<Exercise>, onDone: () -> Unit) {
    var counter by remember { mutableStateOf(0) }
    val nextKey = { counter += 1; counter }
    var days by remember { mutableStateOf(PlanDraft.from(week, nextKey)) }
    var name by remember { mutableStateOf(week.planName ?: "My weekly routine") }
    var picking by remember { mutableStateOf<Pair<Int, Int>?>(null) } // day, row key
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val byId = remember(exercises) { exercises.associateBy { it.id } }
    val scope = rememberCoroutineScope()

    fun updateDay(dow: Int, fn: (DraftDay) -> DraftDay) { days = days.map { if (it.dayOfWeek == dow) fn(it) else it } }
    fun updateRow(dow: Int, key: Int, fn: (DraftRow) -> DraftRow) = updateDay(dow) { d -> d.copy(rows = d.rows.map { if (it.key == key) fn(it) else it }) }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Edit your week", style = MaterialTheme.typography.headlineMedium)
        OutlinedTextField(name, { name = it.take(80) }, label = { Text("Routine name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        days.forEach { d ->
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh)) {
                Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(DAYS[d.dayOfWeek], fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        Text("Rest", style = MaterialTheme.typography.bodySmall)
                        Switch(d.rest, { on -> updateDay(d.dayOfWeek) { it.copy(rest = on) } }, Modifier.padding(start = 6.dp))
                    }
                    if (!d.rest) {
                        OutlinedTextField(d.title, { t -> updateDay(d.dayOfWeek) { it.copy(title = t.take(80)) } }, label = { Text("Workout name (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                        d.rows.forEach { r ->
                            val ex = byId[r.exerciseId]
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    ex?.let { GroupBadge(it.muscleGroup, 28.dp) }
                                    OutlinedButton(onClick = { picking = d.dayOfWeek to r.key }, modifier = Modifier.weight(1f)) { Text(ex?.name ?: "Choose exercise…", maxLines = 1) }
                                    TextButton(onClick = { updateDay(d.dayOfWeek) { day -> day.copy(rows = day.rows.filterNot { it.key == r.key }) } }) { Text("✕") }
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    NumberField(r.sets, "Sets", Modifier.weight(1f)) { v -> updateRow(d.dayOfWeek, r.key) { it.copy(sets = v) } }
                                    NumberField(r.reps, "Reps", Modifier.weight(1f)) { v -> updateRow(d.dayOfWeek, r.key) { it.copy(reps = v) } }
                                    NumberField(r.kg, "kg", Modifier.weight(1f), decimal = true) { v -> updateRow(d.dayOfWeek, r.key) { it.copy(kg = v) } }
                                }
                            }
                        }
                        OutlinedButton(onClick = { updateDay(d.dayOfWeek) { it.copy(rows = it.rows + DraftRow(nextKey(), "", "3", "10", "")) } }) { Text("+ Add exercise") }
                    }
                }
            }
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(enabled = !busy, onClick = {
                PlanDraft.toSchedule(days, byId).fold(
                    { schedule ->
                        busy = true
                        scope.launch {
                            runCatching { api.savePlan(name.trim().ifEmpty { "My weekly routine" }, schedule) }.onSuccess { onDone() }.onFailure { error = it.message }
                            busy = false
                        }
                    },
                    { error = it.message },
                )
            }) { Text(if (busy) "Saving…" else "Save routine") }
            OutlinedButton(onClick = onDone) { Text("Cancel") }
        }
    }

    picking?.let { (dow, key) ->
        ExercisePicker(exercises, onDismiss = { picking = null }) { id ->
            updateRow(dow, key) { it.copy(exerciseId = id) }
            picking = null
        }
    }
}

@Composable
private fun NumberField(value: String, label: String, modifier: Modifier, decimal: Boolean = false, onChange: (String) -> Unit) {
    OutlinedTextField(value, { onChange(it.take(6)) }, modifier, label = { Text(label) }, singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = if (decimal) KeyboardType.Decimal else KeyboardType.Number))
}

/** Searchable exercise list with muscle-group filter. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ExercisePicker(exercises: List<Exercise>, onDismiss: () -> Unit, onPick: (String) -> Unit) {
    var query by remember { mutableStateOf("") }
    var group by remember { mutableStateOf<String?>(null) }
    AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = {},
        dismissButton = { TextButton(onClick = onDismiss) { Text("Close") } },
        title = { Text("Choose exercise") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(query, { query = it }, label = { Text("Search") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    GROUP_ORDER.forEach { g -> FilterChip(group == g, { group = if (group == g) null else g }, label = { Text(groupStyle(g).symbol) }) }
                }
                val q = query.trim().lowercase()
                val shown = exercises.filter { (group == null || it.muscleGroup == group) && (q.isEmpty() || it.name.lowercase().contains(q)) }
                LazyColumn(Modifier.heightIn(max = 360.dp)) {
                    items(shown, key = { it.id }) { e ->
                        Row(Modifier.fillMaxWidth().clickable { onPick(e.id) }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            GroupBadge(e.muscleGroup, 28.dp)
                            Column { Text(e.name); Text(e.equipment, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                        }
                    }
                }
            }
        },
    )
}

/** Questions → a routine sized to the member's days, experience, goal and age. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun RoutineSetupScreen(api: ApiClient, onDone: () -> Unit) {
    var days by remember { mutableStateOf(setOf(0, 1, 2, 3, 4, 5)) }
    var months by remember { mutableStateOf("6") }
    var goal by remember { mutableStateOf("muscle") }
    var height by remember { mutableStateOf("") }
    var weight by remember { mutableStateOf("") }
    var birthYear by remember { mutableStateOf("") }
    var sex by remember { mutableStateOf<String?>(null) }
    var save by remember { mutableStateOf(false) }
    var proposal by remember { mutableStateOf<RoutineProposal?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Build my routine", style = MaterialTheme.typography.headlineMedium)
        val p = proposal
        if (p != null) {
            Section(p.name) {
                Text(p.text)
                UsePlanButton(api, p.name, p.schedule, p.replacesTrainerPlan, onSaved = onDone)
                OutlinedButton(onClick = { proposal = null }) { Text("Change answers") }
            }
            return@Column
        }
        Section("Which days can you train?") {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                DAYS.forEachIndexed { i, d -> FilterChip(i in days, { days = if (i in days) days - i else days + i }, label = { Text(d.take(3)) }) }
            }
        }
        Section("About you") {
            OutlinedTextField(months, { months = it.take(3) }, label = { Text("Months you've trained (0 if new)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.fillMaxWidth())
            Text("Goal", style = MaterialTheme.typography.labelLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                GOALS.forEach { (key, label) -> FilterChip(goal == key, { goal = key }, label = { Text(label) }) }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(height, { height = it.take(5) }, Modifier.weight(1f), label = { Text("Height cm") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
                OutlinedTextField(weight, { weight = it.take(5) }, Modifier.weight(1f), label = { Text("Weight kg") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
            }
            OutlinedTextField(birthYear, { birthYear = it.take(4) }, label = { Text("Birth year (optional)") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), modifier = Modifier.fillMaxWidth())
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf("female" to "Female", "male" to "Male", "other" to "Other").forEach { (k, l) -> FilterChip(sex == k, { sex = if (sex == k) null else k }, label = { Text(l) }) }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Checkbox(save, { save = it })
                Text("Save my height, weight and age to track progress", style = MaterialTheme.typography.bodySmall)
            }
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        Button(enabled = !busy, modifier = Modifier.fillMaxWidth(), onClick = {
            val m = months.toIntOrNull()
            when {
                days.isEmpty() -> error = "Pick at least one day."
                m == null || m < 0 -> error = "Enter how many months you have trained (0 if new)."
                else -> {
                    busy = true
                    scope.launch {
                        runCatching {
                            api.routineSetup(RoutineAnswers(days.sorted(), m, goal, save, height.toDoubleOrNull(), weight.toDoubleOrNull(), birthYear.toIntOrNull(), sex))
                        }.onSuccess { proposal = it; error = null }.onFailure { error = it.message }
                        busy = false
                    }
                }
            }
        }) { Text(if (busy) "Building…" else "Build my routine") }
    }
}

/** Saves a proposed routine; shared with the coach chat. */
@Composable
fun UsePlanButton(api: ApiClient, name: String, schedule: List<PlanDayDraft>, replacesTrainerPlan: Boolean, onSaved: () -> Unit = {}) {
    var state by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    if (state == "saved") { Text("Saved. \"$name\" is now your weekly routine.", color = MaterialTheme.colorScheme.primary); return }
    Button(enabled = !busy, onClick = {
        busy = true
        scope.launch {
            runCatching { api.savePlan(name, schedule) }.onSuccess { state = "saved"; onSaved() }.onFailure { state = it.message ?: "Couldn't save." }
            busy = false
        }
    }) { Text(if (replacesTrainerPlan) "Use this plan instead" else "Use this plan") }
    state?.takeIf { it != "saved" }?.let { Text(it, color = MaterialTheme.colorScheme.error) }
}
