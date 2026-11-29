package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.FilterChip
import androidx.compose.ui.Alignment
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.rememberLoad
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.gym.app.GymApplication
import com.gym.app.playback.OfflineStore
import com.gym.app.ui.components.Section
import kotlinx.coroutines.launch

@Composable
fun ProfileScreen(app: GymApplication, onSignOut: () -> Unit) {
    val downloads by app.offline.entries.collectAsState()
    val scope = rememberCoroutineScope()
    val cleanup = rememberLoad { app.api.cleanupDays() }
    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Profile", style = MaterialTheme.typography.headlineSmall)
        Section("Offline music") {
            Text("${downloads.size} tracks · ${formatBytes(app.offline.usedBytes)} of ${formatBytes(OfflineStore.MAX_BYTES)}")
            Text("Only gym-library tracks can be saved offline. YouTube content is never downloaded.", style = MaterialTheme.typography.bodySmall)
            LoadView(cleanup.state) { days ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Auto-remove unplayed after", Modifier.weight(1f))
                    listOf(0, 7, 30).forEach { d ->
                        FilterChip(selected = days == d, onClick = {
                            scope.launch { runCatching { app.api.setCleanupDays(d) }; cleanup.reload() }
                        }, label = { Text(if (d == 0) "Never" else "$d days") })
                    }
                }
            }
            OutlinedButton(onClick = { scope.launch { app.offline.cleanup() } }) { Text("Run auto-cleanup now") }
            OutlinedButton(onClick = { scope.launch { downloads.forEach { app.offline.remove(it.trackId) } } }) { Text("Remove all downloads") }
        }
        Section("AI privacy") {
            Text("AI consent, chat history and data sharing are managed in the web app under Profile → AI settings.")
        }
        Button(onClick = onSignOut) { Text("Sign out") }
    }
}
