package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.gym.app.GymApplication
import com.gym.app.playback.PlayerConnection
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.Section
import com.gym.app.ui.components.rememberLoad
import kotlinx.coroutines.launch

/** Today's plan plus the workout-music offer. Set logging lives on the web app for this release. */
@Composable
fun WorkoutsScreen(app: GymApplication, player: PlayerConnection) {
    val today = rememberLoad { app.api.today() }
    val names = rememberLoad { app.api.exercises().associate { it.id to it.name } }
    val scope = rememberCoroutineScope()
    var message by remember { mutableStateOf<String?>(null) }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        LoadView(today.state) { t ->
            Text(t.title ?: "Rest day", style = MaterialTheme.typography.headlineSmall)
            val focus = t.focus
            if (focus != null) {
                Section("Workout music") {
                    Button(onClick = {
                        scope.launch {
                            message = runCatching {
                                val offer = app.api.workoutOffer(focus) ?: return@runCatching "No playlist for $focus yet. Pick one in Music."
                                val queue = playNative(app, player, offer.id)
                                if (queue == 0) "That playlist has no gym-library tracks to play here." else "Playing ${offer.name}"
                            }.getOrElse { it.message ?: "Couldn't start music." }
                        }
                    }) { Text("Play my $focus playlist") }
                    message?.let { Text(it) }
                }
            }
            val lookup = (names.state as? com.gym.app.ui.components.Load.Ready)?.value.orEmpty()
            t.exercises.forEach { e ->
                Section(lookup[e.exerciseId] ?: "Exercise") {
                    Text("${e.sets} × ${e.reps}" + (e.targetWeightKg?.let { " @ ${it} kg" } ?: ""))
                    if (e.notes.isNotBlank()) Text(e.notes, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}
