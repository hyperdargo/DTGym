package com.gym.app.playback

import com.gym.app.data.ApiClient
import com.gym.app.data.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withContext
import java.io.File

/**
 * App-private offline storage for gym-library tracks (owned/licensed audio only). Files live in
 * internal storage, so other apps cannot read them and uninstalling removes them.
 */
class OfflineStore(filesDir: File, private val api: ApiClient) {
    private val dir = File(filesDir, "offline").apply { mkdirs() }
    private val index = File(dir, "index.json")

    private val _entries = MutableStateFlow(load())
    val entries: StateFlow<List<OfflineEntry>> = _entries.asStateFlow()

    private val _progress = MutableStateFlow<Map<String, Float>>(emptyMap())
    val progress: StateFlow<Map<String, Float>> = _progress.asStateFlow()

    fun fileFor(trackId: String): File? = File(dir, "$trackId.audio").takeIf { it.exists() && isDownloaded(trackId) }

    fun isDownloaded(trackId: String) = _entries.value.any { it.trackId == trackId }

    val usedBytes: Long get() = OfflinePolicy.totalBytes(_entries.value)

    suspend fun download(track: Track) {
        if (isDownloaded(track.id)) return
        _progress.update { it + (track.id to 0f) }
        try {
            val url = api.streamUrl(track.id, purpose = "download") // records the download grant server-side
            api.download(url, File(dir, "${track.id}.audio")) { p -> _progress.update { it + (track.id to p) } }
            val now = System.currentTimeMillis()
            save(_entries.value + OfflineEntry(track.id, track.title, track.artist, track.sizeBytes, now, now))
            cleanup()
        } finally {
            _progress.update { it - track.id }
        }
    }

    suspend fun remove(trackId: String) = withContext(Dispatchers.IO) {
        File(dir, "$trackId.audio").delete()
        save(_entries.value.filterNot { it.trackId == trackId })
        runCatching { api.releaseDownload(trackId) }
    }

    fun markPlayed(trackId: String) {
        if (isDownloaded(trackId)) save(OfflinePolicy.markPlayed(_entries.value, trackId, System.currentTimeMillis()))
    }

    /** Applies the member's auto-cleanup setting and the on-device size cap. */
    suspend fun cleanup(maxBytes: Long = MAX_BYTES) {
        val days = runCatching { api.cleanupDays() }.getOrDefault(0)
        OfflinePolicy.selectForCleanup(_entries.value, System.currentTimeMillis(), days, maxBytes).forEach { remove(it.trackId) }
    }

    private fun load(): List<OfflineEntry> = if (index.exists()) OfflinePolicy.decode(index.readText()) else emptyList()

    @Synchronized
    private fun save(next: List<OfflineEntry>) {
        index.writeText(OfflinePolicy.encode(next))
        _entries.value = next
    }

    companion object {
        const val MAX_BYTES = 2L * 1024 * 1024 * 1024
    }
}
