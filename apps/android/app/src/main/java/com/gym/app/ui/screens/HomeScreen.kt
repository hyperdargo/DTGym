package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.data.Me
import com.gym.app.ui.components.GroupBadge
import com.gym.app.ui.components.Load
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.Section
import com.gym.app.ui.components.StatTile
import com.gym.app.ui.components.fmtKg
import com.gym.app.ui.components.groupOfTitle
import com.gym.app.ui.components.rememberLoad
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/** First screen: today's workout and your numbers at a glance. */
@Composable
fun HomeScreen(api: ApiClient, me: Me?, onCoach: () -> Unit, onWorkout: () -> Unit, onProgress: () -> Unit) {
    val today = rememberLoad { api.today() }
    val week = rememberLoad { runCatching { api.weekProgress() }.getOrNull() }
    val visits = rememberLoad { runCatching { api.visits() }.getOrNull() }
    val stats = rememberLoad { runCatching { api.stats(4) }.getOrNull() }
    val body = rememberLoad { runCatching { api.body() }.getOrNull() }
    val motivation = rememberLoad { runCatching { api.latestMotivation() }.getOrNull() }
    val date = LocalDate.now().format(DateTimeFormatter.ofPattern("EEEE, d MMMM", Locale.ENGLISH))

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 96.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(date.uppercase(), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
        Text("Hi ${me?.name?.substringBefore(' ')?.ifBlank { null } ?: "there"}", style = MaterialTheme.typography.headlineLarge)

        LoadView(today.state) { t ->
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                Column(Modifier.padding(16.dp).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        groupOfTitle(t.title)?.let { GroupBadge(it, 44.dp) }
                        Column(Modifier.weight(1f)) {
                            Text("TODAY · ${t.dayName.uppercase()}", style = MaterialTheme.typography.labelSmall)
                            Text(t.title ?: if (t.planName == null) "No routine yet" else "Rest day", style = MaterialTheme.typography.headlineSmall)
                            if (t.swapped && t.title == null) Text("You asked the coach for a rest day. Your trainer's plan is unchanged.", style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    t.done.forEach { d ->
                        Text("✓ Done today: ${d.title} · ${d.sets} sets · ~${d.kcal} kcal", style = MaterialTheme.typography.titleSmall)
                        if (d.exercises.isNotEmpty()) Text(d.exercises.joinToString(", "), style = MaterialTheme.typography.bodySmall)
                    }
                    t.tomorrow?.let { Text(it, style = MaterialTheme.typography.bodyMedium) }
                    when {
                        t.done.isNotEmpty() -> OutlinedButton(onClick = onProgress) { Text("See your stats") }
                        t.exercises.isNotEmpty() -> {
                            Text("${t.exercises.size} exercises · ${t.exercises.sumOf { it.sets }} sets", style = MaterialTheme.typography.bodyMedium)
                            Button(onClick = onWorkout, modifier = Modifier.fillMaxWidth()) { Text("Start workout") }
                        }
                        t.planName == null -> OutlinedButton(onClick = onWorkout) { Text("Build my routine") }
                        else -> Text("Recovery counts too. Light walking or mobility is a great option.")
                    }
                }
            }
        }

        Text("This week", style = MaterialTheme.typography.titleMedium)
        val w = (week.state as? Load.Ready)?.value
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            StatTile(w?.let { "${it.sessions}/${it.planned}" } ?: "—", "workouts", Modifier.weight(1f))
            StatTile(w?.let { "${it.sets}" } ?: "—", "sets logged", Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            StatTile((visits.state as? Load.Ready)?.value?.let { com.gym.app.data.StatsMath.hours(it.weekMinutes) } ?: "—", "gym time", Modifier.weight(1f))
            StatTile(w?.let { fmtKg(it.volumeKg) } ?: "—", "volume", Modifier.weight(1f), unit = "kg")
        }
        (stats.state as? Load.Ready)?.value?.let { s -> if (s.days.isNotEmpty()) StreakCard(s, compact = true) }
        val b = (body.state as? Load.Ready)?.value
        if (b != null && b.consent && b.logs.isNotEmpty()) {
            Card(onClick = onProgress, colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                Row(Modifier.padding(14.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Body weight", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text("${fmtKg(b.logs.last().weightKg)} kg", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Black)
                    }
                    b.changeKg?.let { Text((if (it > 0) "+" else "") + fmtKg(it) + " kg since start", style = MaterialTheme.typography.bodySmall) }
                }
            }
        } else {
            OutlinedButton(onClick = onProgress) { Text("Track your weight progress") }
        }

        BodyCheckInCard(api)
        GymTimerCard(api)
        WaterCard(api)
        LoadView(motivation.state) { text -> if (text != null) Section("From your coach") { Text(text) } }
        Section("AI Coach") {
            Text("Ask about today's workout, change your routine, or check your progress.")
            OutlinedButton(onClick = onCoach) { Text("Open AI Coach") }
        }
    }
}
