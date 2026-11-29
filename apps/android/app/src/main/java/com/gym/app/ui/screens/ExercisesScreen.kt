package com.gym.app.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.YouTubePlayer
import com.gym.app.ui.components.rememberLoad

@Composable
fun ExercisesScreen(api: ApiClient, onOpen: (String) -> Unit) {
    val exercises = rememberLoad { api.exercises() }
    var query by remember { mutableStateOf("") }
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        OutlinedTextField(query, { query = it }, label = { Text("Search exercises") }, singleLine = true, modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp))
        LoadView(exercises.state) { list ->
            val q = query.trim().lowercase()
            LazyColumn {
                items(list.filter { q.isEmpty() || it.name.lowercase().contains(q) || it.muscleGroup.lowercase().contains(q) }, key = { it.id }) { e ->
                    ListItem(
                        headlineContent = { Text(e.name) },
                        supportingContent = { Text("${e.muscleGroup} · ${e.equipment}") },
                        modifier = Modifier.clickable { onOpen(e.id) },
                    )
                }
            }
        }
    }
}

@Composable
fun ExerciseDetailScreen(api: ApiClient, id: String) {
    val exercise = rememberLoad(id) { api.exercises().first { it.id == id } }
    val videos = rememberLoad(id) { api.exerciseVideos(id) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        LoadView(exercise.state) { e ->
            Text(e.name, style = MaterialTheme.typography.headlineSmall)
            Text(e.instructions)
        }
        LoadView(videos.state) { list ->
            val playable = list.filter { it.status == "available" || it.status == "unknown" }
            if (playable.isEmpty()) Text("No demo video is available for this exercise right now.")
            playable.take(3).forEach { v ->
                Text(v.title, style = MaterialTheme.typography.titleSmall)
                YouTubePlayer(videoId = v.youtubeId)
            }
        }
    }
}
