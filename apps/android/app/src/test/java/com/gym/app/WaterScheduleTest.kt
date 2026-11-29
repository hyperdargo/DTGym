package com.gym.app

import com.gym.app.wellness.WaterPrefs
import com.gym.app.wellness.WaterSchedule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId

class WaterScheduleTest {
    private val zone = ZoneId.of("Asia/Kathmandu")
    private val prefs = WaterPrefs(true, 90, LocalTime.of(8, 0), LocalTime.of(21, 0))
    private fun at(local: String) = java.time.LocalDateTime.parse(local).atZone(zone).toInstant()

    @Test fun beforeWindowWaitsForStart() {
        assertEquals(at("2026-11-29T08:00"), WaterSchedule.nextAt(at("2026-11-29T06:30"), zone, prefs))
    }

    @Test fun insideWindowAddsInterval() {
        assertEquals(at("2026-11-29T11:30"), WaterSchedule.nextAt(at("2026-11-29T10:00"), zone, prefs))
    }

    @Test fun recentDrinkRestartsTheCountdown() {
        assertEquals(at("2026-11-29T11:10"), WaterSchedule.nextAt(at("2026-11-29T10:00"), zone, prefs, lastDrinkAt = at("2026-11-29T09:40")))
    }

    @Test fun pastWindowEndRollsToTomorrow() {
        assertEquals(at("2026-11-30T08:00"), WaterSchedule.nextAt(at("2026-11-29T20:00"), zone, prefs))
    }

    @Test fun disabledOrBrokenWindowMeansNoReminder() {
        assertNull(WaterSchedule.nextAt(at("2026-11-29T10:00"), zone, prefs.copy(enabled = false)))
        assertNull(WaterSchedule.nextAt(at("2026-11-29T10:00"), zone, prefs.copy(end = LocalTime.of(7, 0))))
    }

    @Test fun windowCheckAndParsing() {
        assertTrue(WaterSchedule.inWindow(at("2026-11-29T12:00"), zone, prefs))
        assertFalse(WaterSchedule.inWindow(at("2026-11-29T22:00"), zone, prefs))
        val parsed = WaterPrefs.parse(true, 5, "bad", "20:30")
        assertEquals(15, parsed.everyMin)
        assertEquals(LocalTime.of(8, 0), parsed.start)
        assertEquals(LocalTime.of(20, 30), parsed.end)
    }
}
