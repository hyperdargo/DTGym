package com.gym.app

import com.gym.app.playback.OfflineEntry
import com.gym.app.playback.OfflinePolicy
import com.gym.app.playback.OfflinePolicy.DAY_MS
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflinePolicyTest {
    private val now = 100 * DAY_MS
    private fun entry(id: String, size: Long, playedDaysAgo: Long) =
        OfflineEntry(id, "T$id", "A", size, downloadedAt = now - 60 * DAY_MS, lastPlayedAt = now - playedDaysAgo * DAY_MS)

    @Test
    fun removesTracksUnplayedLongerThanCleanupDays() {
        val entries = listOf(entry("a", 10, 1), entry("b", 10, 40), entry("c", 10, 31))
        assertEquals(listOf("b", "c"), OfflinePolicy.selectForCleanup(entries, now, 30, Long.MAX_VALUE).map { it.trackId })
    }

    @Test
    fun zeroDaysDisablesAgeCleanup() {
        val entries = listOf(entry("a", 10, 400))
        assertTrue(OfflinePolicy.selectForCleanup(entries, now, 0, Long.MAX_VALUE).isEmpty())
    }

    @Test
    fun evictsLeastRecentlyPlayedUntilUnderSizeCap() {
        val entries = listOf(entry("new", 50, 1), entry("old", 50, 20), entry("mid", 50, 5))
        val removed = OfflinePolicy.selectForCleanup(entries, now, 0, 100).map { it.trackId }
        assertEquals(listOf("old"), removed)
    }

    @Test
    fun markPlayedIsImmutableAndRoundTripsThroughJson() {
        val entries = listOf(entry("a", 10, 9))
        val updated = OfflinePolicy.markPlayed(entries, "a", now)
        assertEquals(now - 9 * DAY_MS, entries[0].lastPlayedAt)
        assertEquals(now, updated[0].lastPlayedAt)
        assertEquals(updated, OfflinePolicy.decode(OfflinePolicy.encode(updated)))
        assertTrue(OfflinePolicy.decode("not json").isEmpty())
    }
}
