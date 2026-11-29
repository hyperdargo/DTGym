package com.gym.app

import com.gym.app.data.Parse
import com.gym.app.wellness.BodyCheckInSchedule
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

class BodyCheckInTest {
    private val utc = ZoneOffset.UTC

    @Test fun nudgesAtTenOnTheDueDate() {
        val at = BodyCheckInSchedule.nextAt(Instant.parse("2026-11-29T06:00:00Z"), utc, LocalDate.parse("2026-12-01"), null, null)
        assertEquals(Instant.parse("2026-12-01T10:00:00Z"), at)
    }

    @Test fun overdueNudgesTomorrowNotNow() {
        val at = BodyCheckInSchedule.nextAt(Instant.parse("2026-11-29T22:00:00Z"), utc, LocalDate.parse("2026-11-20"), null, null)
        assertEquals(Instant.parse("2026-11-30T10:00:00Z"), at)
    }

    @Test fun respectsQuietHoursIncludingOvernight() {
        assertTrue(BodyCheckInSchedule.inQuiet(java.time.LocalTime.of(23, 0), "22:00", "07:00"))
        assertFalse(BodyCheckInSchedule.inQuiet(java.time.LocalTime.of(12, 0), "22:00", "07:00"))
        val at = BodyCheckInSchedule.nextAt(Instant.parse("2026-11-29T06:00:00Z"), utc, LocalDate.parse("2026-12-01"), "09:00", "11:30")
        assertEquals(Instant.parse("2026-12-01T11:30:00Z"), at)
    }

    @Test fun parsesBodyViewAndAdjustment() {
        val o = JSONObject("""{"logs":[],"latest":{"weightKg":80.5,"date":"2026-11-29"},"careNote":"care","profile":{"consent":true},
            "checkIn":{"consent":true,"due":false,"nextDue":"2026-12-06","quietHours":{"start":"22:00","end":"07:00"},"prompt":"p"},
            "adjustment":{"message":"Here's **Push (tuned for you)**:\n- **Bench** — 4 × 6 _(was 3 × 10)_","override":{"id":"o1","date":"2026-12-01","title":"Push (tuned for you)"}}}""")
        val c = Parse.bodyCheckIn(o)
        assertTrue(c.consent)
        assertEquals(LocalDate.parse("2026-12-06"), c.nextDue)
        assertEquals("22:00", c.quietStart)
        assertEquals(80.5, c.latestKg!!, 0.001)
        val adj = Parse.bodyAdjustment(o.optJSONObject("adjustment"))!!
        assertEquals("o1", adj.offer?.id)
        assertEquals("Tuesday", adj.offer?.dayName)
        assertFalse(adj.message.contains("**"))
        assertTrue(adj.message.contains("(was 3 × 10)"))
        assertNull(Parse.bodyAdjustment(null))
    }
}
