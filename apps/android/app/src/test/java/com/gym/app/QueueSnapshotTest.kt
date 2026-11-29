package com.gym.app

import com.gym.app.playback.QueueItem
import com.gym.app.playback.QueueSnapshot
import com.gym.app.ui.components.embedHtml
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class QueueSnapshotTest {
    @Test
    fun roundTripsQueueForPlaybackResumption() {
        val snap = QueueSnapshot(listOf(QueueItem("t1", "Lift", "DJ"), QueueItem("t2", "Run", "DJ")), 1, 42_000, true, 2)
        assertEquals(snap, QueueSnapshot.decode(snap.encode()))
    }

    @Test
    fun rejectsEmptyOrCorruptAndClampsIndex() {
        assertNull(QueueSnapshot.decode(null))
        assertNull(QueueSnapshot.decode("{"))
        assertNull(QueueSnapshot.decode("""{"items":[]}"""))
        val clamped = QueueSnapshot.decode("""{"items":[{"trackId":"a"}],"index":9,"positionMs":-5}""")
        assertEquals(0, clamped?.index)
        assertEquals(0L, clamped?.positionMs)
    }

    @Test
    fun youtubeEmbedUsesOnlyTheOfficialPlayerAndRejectsInjectedIds() {
        val html = embedHtml("dQw4w9WgXcQ", null)
        assertTrue(html.contains("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"))
        val bad = embedHtml("x\" onload=\"alert(1)", null)
        assertFalse(bad.contains("onload"))
        assertTrue(bad.contains("about:blank"))
        assertTrue(embedHtml(null, "PL1234567").contains("videoseries?list=PL1234567"))
    }
}
