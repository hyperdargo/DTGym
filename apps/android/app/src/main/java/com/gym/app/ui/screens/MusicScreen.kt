package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.media3.common.Player
import com.gym.app.GymApplication
import com.gym.app.data.PlaybackEntry
import com.gym.app.data.Track
import com.gym.app.playback.MediaItems
import com.gym.app.playback.PlayerConnection
import com.gym.app.playback.QueueItem
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.Section
import com.gym.app.ui.components.YouTubePlayer
import com.gym.app.ui.components.rememberLoad
import kotlinx.coroutines.launch

/** Resolves a playlist and hands its gym-library tracks to the native player. Returns how many were queued. */
suspend fun playNative(app: GymApplication, player: PlayerConnection, playlistId: String): Int {
    val entries = app.api.playlistPlayback(playlistId).filterIsInstance<PlaybackEntry.Native>()
    val items = entries.map { e ->
        val file = app.offline.fileFor(e.track.id)
        if (file != null) MediaItems.build(QueueItem(e.track.id, e.track.title, e.track.artist), android.net.Uri.fromFile(file).toString())
        else MediaItems.forTrack(e.track, e.url)
    }
    player.play(items)
    return items.size
}

@Composable
fun MusicScreen(app: GymApplication, player: PlayerConnection) {
    val playlists = rememberLoad { app.api.playlists() }
    val tracks = rememberLoad { app.api.tracks() }
    val now by player.state.collectAsState()
    val downloads by app.offline.entries.collectAsState()
    val progress by app.offline.progress.collectAsState()
    val scope = rememberCoroutineScope()
    var youtube by remember { mutableStateOf<PlaybackEntry.YouTube?>(null) }
    var message by remember { mutableStateOf<String?>(null) }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Music", style = MaterialTheme.typography.headlineSmall)
        message?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        if (now.hasMedia) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { player.toggleShuffle() }) { Text(if (now.shuffle) "Shuffle on" else "Shuffle off") }
                OutlinedButton(onClick = { player.cycleRepeat() }) {
                    Text(when (now.repeatMode) { Player.REPEAT_MODE_ALL -> "Repeat all"; Player.REPEAT_MODE_ONE -> "Repeat one"; else -> "Repeat off" })
                }
            }
        }
        Section("Playlists") {
            LoadView(playlists.state) { list ->
                if (list.isEmpty()) Text("No playlists yet.")
                list.forEach { p ->
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(p.name + (p.workoutFocus?.let { " · $it" } ?: ""), Modifier.weight(1f))
                        TextButton(onClick = {
                            scope.launch {
                                runCatching {
                                    youtube = app.api.playlistPlayback(p.id).filterIsInstance<PlaybackEntry.YouTube>().firstOrNull()
                                    playNative(app, player, p.id)
                                }.onFailure { message = it.message }
                            }
                        }) { Text("Play") }
                    }
                }
            }
        }
        youtube?.let { yt ->
            Section("YouTube (foreground only)") { YouTubePlayer(playlistId = yt.youtubePlaylistId) }
        }
        Section("Gym library") {
            Text("Downloaded: ${downloads.size} tracks · ${formatBytes(app.offline.usedBytes)}", style = MaterialTheme.typography.bodySmall)
            LoadView(tracks.state) { list ->
                list.forEach { t -> TrackRow(app, player, t, downloaded = downloads.any { it.trackId == t.id }, progress = progress[t.id]) { message = it } }
            }
        }
    }
}

@Composable
private fun TrackRow(app: GymApplication, player: PlayerConnection, t: Track, downloaded: Boolean, progress: Float?, onError: (String?) -> Unit) {
    val scope = rememberCoroutineScope()
    Column {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(t.title)
                Text("${t.artist} · ${t.category}" + if (downloaded) " · offline" else "", style = MaterialTheme.typography.bodySmall)
            }
            TextButton(onClick = {
                scope.launch {
                    runCatching { player.play(listOf(MediaItems.resolve(QueueItem(t.id, t.title, t.artist), app.offline, app.api))) }
                        .onFailure { onError(it.message) }
                }
            }) { Text("Play") }
            TextButton(enabled = progress == null, onClick = {
                scope.launch {
                    runCatching { if (downloaded) app.offline.remove(t.id) else app.offline.download(t) }.onFailure { onError(it.message) }
                }
            }) { Text(if (downloaded) "Remove" else "Download") }
        }
        if (progress != null) LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth())
    }
}

internal fun formatBytes(bytes: Long): String = when {
    bytes >= 1L shl 30 -> "%.1f GB".format(bytes / (1L shl 30).toDouble())
    bytes >= 1L shl 20 -> "%.1f MB".format(bytes / (1L shl 20).toDouble())
    else -> "${bytes / 1024} KB"
}
