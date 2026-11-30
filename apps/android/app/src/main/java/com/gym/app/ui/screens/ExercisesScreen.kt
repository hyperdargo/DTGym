package com.gym.app.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.data.Calories
import com.gym.app.data.Exercise
import com.gym.app.data.LoggedSet
import com.gym.app.ui.components.ExercisePoster
import com.gym.app.ui.components.Boxes
import com.gym.app.ui.components.GOALS
import com.gym.app.ui.components.GROUP_ORDER
import com.gym.app.ui.components.GoalBoxes
import com.gym.app.ui.components.GroupBadge
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.Pill
import com.gym.app.ui.components.Section
import com.gym.app.ui.components.YouTubePlayer
import com.gym.app.ui.components.groupStyle
import com.gym.app.ui.components.rememberLoad

/** Pure: filter by text and muscle group, then sort best-first for a goal (ties by name). */
fun filterExercises(list: List<Exercise>, query: String, group: String?, goal: String?): List<Exercise> {
    val q = query.trim().lowercase()
    val hits = list.filter { e ->
        (group == null || e.muscleGroup == group) &&
            (q.isEmpty() || e.name.lowercase().contains(q) || e.muscleGroup.contains(q) || e.equipment.lowercase().contains(q))
    }
    return if (goal == null) hits.sortedBy { it.name } else hits.sortedWith(compareByDescending<Exercise> { it.ratings[goal] ?: 0 }.thenBy { it.name })
}

@Composable
fun ExercisesScreen(api: ApiClient, onOpen: (String) -> Unit) {
    val exercises = rememberLoad { api.exercises() }
    var query by remember { mutableStateOf("") }
    var group by remember { mutableStateOf<String?>(null) }
    var goal by remember { mutableStateOf<String?>(null) }
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        OutlinedTextField(query, { query = it }, label = { Text("Search exercises") }, singleLine = true, modifier = Modifier.fillMaxWidth().padding(top = 8.dp))
        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 8.dp)) {
            item { FilterChip(group == null, { group = null }, { Text("All") }) }
            items(GROUP_ORDER) { g -> FilterChip(group == g, { group = if (group == g) null else g }, { Text("${groupStyle(g).symbol} ${groupStyle(g).label}") }) }
        }
        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
            item { Text("Best for", style = MaterialTheme.typography.labelMedium) }
            items(GOALS) { (key, label) -> FilterChip(goal == key, { goal = if (goal == key) null else key }, { Text(label) }) }
        }
        LoadView(exercises.state) { list ->
            val shown = filterExercises(list, query, group, goal)
            Text("${shown.size} exercises", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            LazyColumn(verticalArrangement = Arrangement.spacedBy(2.dp), contentPadding = PaddingValues(bottom = 96.dp)) {
                items(shown, key = { it.id }) { e -> ExerciseRow(e, goal) { onOpen(e.id) } }
            }
        }
    }
}

@Composable
private fun ExerciseRow(e: Exercise, goal: String?, onClick: () -> Unit) {
    Row(Modifier.fillMaxWidth().clickable(onClick = onClick).padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        GroupBadge(e.muscleGroup, 40.dp)
        Column(Modifier.weight(1f)) {
            Text(e.name, style = MaterialTheme.typography.titleSmall)
            Text(listOf(groupStyle(e.muscleGroup).label, e.equipment, e.kind).filter { it.isNotBlank() }.distinct().joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        val key = goal ?: e.ratings.maxByOrNull { it.value }?.key
        if (key != null) {
            Column(horizontalAlignment = Alignment.End) {
                Text(GOALS.firstOrNull { it.first == key }?.second.orEmpty(), style = MaterialTheme.typography.labelSmall)
                Boxes(e.ratings[key] ?: 0, 9.dp)
            }
        }
    }
    HorizontalDivider()
}

@Composable
fun ExerciseDetailScreen(api: ApiClient, id: String) {
    val exercise = rememberLoad(id) { api.exercises().first { it.id == id } }
    val videos = rememberLoad(id) { api.exerciseVideos(id) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 96.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        LoadView(exercise.state) { e ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                GroupBadge(e.muscleGroup, 52.dp)
                Column {
                    Text(e.name, style = MaterialTheme.typography.headlineSmall)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Pill(groupStyle(e.muscleGroup).label, groupStyle(e.muscleGroup).tint)
                        if (e.kind.isNotBlank()) Pill(e.kind)
                        if (e.equipment.isNotBlank() && e.equipment != e.kind) Pill(e.equipment, MaterialTheme.colorScheme.secondary)
                    }
                }
            }
            if (e.ratings.isNotEmpty()) Section("Good for") { GoalBoxes(e.ratings) }
            if (e.instructions.isNotBlank()) Section("Quick cues") { Text(e.instructions) }
        }
        // Outside the exercise loader: the poster comes from the phone's cache when there is no signal.
        Section("How to do it") { ExercisePoster(api, id) }
        LoadView(videos.state) { list ->
            val playable = list.filter { it.status == "available" || it.status == "unknown" }
            if (playable.isEmpty()) Text("No demo video is available for this exercise right now.")
            playable.take(3).forEach { v ->
                Text(v.title, style = MaterialTheme.typography.titleSmall)
                YouTubePlayer(videoId = v.youtubeId)
            }
        }
        CalorieCalculator()
    }
}

@Composable
private fun CalorieCalculator() {
    var kg by remember { mutableStateOf("20") }
    var reps by remember { mutableStateOf("12") }
    var sets by remember { mutableStateOf("3") }
    var body by remember { mutableStateOf(Calories.DEFAULT_BODY_KG.toInt().toString()) }
    Section("Calorie calculator") {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NumberField("Weight kg", kg, Modifier.weight(1f)) { kg = it }
            NumberField("Reps", reps, Modifier.weight(1f)) { reps = it }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NumberField("Sets", sets, Modifier.weight(1f)) { sets = it }
            NumberField("Your weight kg", body, Modifier.weight(1f)) { body = it }
        }
        val w = kg.toDoubleOrNull() ?: 0.0
        val r = reps.toIntOrNull()?.coerceIn(0, 100) ?: 0
        val n = sets.toIntOrNull()?.coerceIn(0, 20) ?: 0
        val b = body.toDoubleOrNull()?.takeIf { it in 25.0..350.0 } ?: Calories.DEFAULT_BODY_KG
        if (r > 0 && n > 0) {
            val one = Calories.perSet(w, r, b)
            val all = Calories.session(List(n) { LoggedSet("x", w, r) }, b)
            Text("One set: about ${"%.1f".format(one)} kcal", style = MaterialTheme.typography.titleMedium)
            Text("$n sets with rest: about $all kcal", style = MaterialTheme.typography.titleMedium)
        }
        Text("An estimate from time under load and the weight moved. Real burn varies with tempo, rest and your body.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun NumberField(label: String, value: String, modifier: Modifier, onChange: (String) -> Unit) {
    OutlinedTextField(value, { onChange(it.filter { c -> c.isDigit() || c == '.' }.take(6)) }, modifier, label = { Text(label) }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
}
