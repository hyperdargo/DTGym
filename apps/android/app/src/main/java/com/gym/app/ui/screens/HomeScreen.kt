package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.Section
import com.gym.app.ui.components.rememberLoad

@Composable
fun HomeScreen(api: ApiClient, onCoach: () -> Unit, onWorkout: () -> Unit) {
    val today = rememberLoad { api.today() }
    val motivation = rememberLoad { runCatching { api.latestMotivation() }.getOrNull() }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Today", style = MaterialTheme.typography.headlineSmall)
        BodyCheckInCard(api)
        GymTimerCard(api)
        LoadView(today.state) { t ->
            Section(t.title?.let { "${t.dayName}: $it" } ?: "${t.dayName}: rest day") {
                if (t.swapped) Text("Your pick for today via the coach. Your trainer's plan is unchanged.", style = MaterialTheme.typography.bodySmall)
                if (t.exercises.isEmpty()) Text("Nothing scheduled. Recovery counts too.")
                else Text("${t.exercises.size} exercises from ${t.planName ?: "your plan"}")
                if (t.exercises.isNotEmpty()) Button(onClick = onWorkout) { Text("Start workout") }
            }
        }
        WaterCard(api)
        LoadView(motivation.state) { text ->
            if (text != null) Section("From your coach") { Text(text) }
        }
        Section("AI Coach") {
            Text("Ask about today's workout, form, recovery or your progress.")
            OutlinedButton(onClick = onCoach) { Text("Open AI Coach") }
        }
    }
}
