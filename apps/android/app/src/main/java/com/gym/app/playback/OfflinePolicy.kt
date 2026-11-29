package com.gym.app.playback

import org.json.JSONArray
import org.json.JSONObject

/** One downloaded gym-library track. YouTube content is never stored offline. */
data class OfflineEntry(
    val trackId: String,
    val title: String,
    val artist: String,
    val sizeBytes: Long,
    val downloadedAt: Long,
    val lastPlayedAt: Long,
)

/** Pure rules for offline storage so they can be unit-tested without a device. */
object OfflinePolicy {
    const val DAY_MS = 24L * 60 * 60 * 1000

    fun totalBytes(entries: List<OfflineEntry>): Long = entries.sumOf { it.sizeBytes }

    /**
     * Tracks to remove: anything unplayed for [cleanupDays] (0 = never by age), then the
     * least-recently-played tracks until the total fits [maxBytes].
     */
    fun selectForCleanup(entries: List<OfflineEntry>, now: Long, cleanupDays: Int, maxBytes: Long): List<OfflineEntry> {
        val stale = if (cleanupDays <= 0) emptyList() else entries.filter { now - lastUse(it) > cleanupDays * DAY_MS }
        val remaining = (entries - stale.toSet()).sortedBy(::lastUse)
        var total = totalBytes(remaining)
        val overflow = remaining.takeWhile { entry ->
            val over = total > maxBytes
            if (over) total -= entry.sizeBytes
            over
        }
        return stale + overflow
    }

    fun markPlayed(entries: List<OfflineEntry>, trackId: String, now: Long): List<OfflineEntry> =
        entries.map { if (it.trackId == trackId) it.copy(lastPlayedAt = now) else it }

    private fun lastUse(e: OfflineEntry) = maxOf(e.downloadedAt, e.lastPlayedAt)

    fun encode(entries: List<OfflineEntry>): String = JSONArray(entries.map {
        JSONObject()
            .put("trackId", it.trackId).put("title", it.title).put("artist", it.artist)
            .put("sizeBytes", it.sizeBytes).put("downloadedAt", it.downloadedAt).put("lastPlayedAt", it.lastPlayedAt)
    }).toString()

    fun decode(text: String): List<OfflineEntry> = runCatching {
        val arr = JSONArray(text)
        (0 until arr.length()).map {
            val o = arr.getJSONObject(it)
            OfflineEntry(o.getString("trackId"), o.optString("title"), o.optString("artist"), o.optLong("sizeBytes"), o.optLong("downloadedAt"), o.optLong("lastPlayedAt"))
        }
    }.getOrDefault(emptyList())
}
