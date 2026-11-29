package com.gym.app.wellness

import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime

/** Reminder settings mirrored from the member's server-side wellness prefs. */
data class WaterPrefs(val enabled: Boolean, val everyMin: Int, val start: LocalTime, val end: LocalTime) {
    companion object {
        val DEFAULT = WaterPrefs(true, 90, LocalTime.of(8, 0), LocalTime.of(21, 0))

        fun parse(enabled: Boolean, everyMin: Int, start: String, end: String): WaterPrefs = WaterPrefs(
            enabled,
            everyMin.coerceIn(15, 24 * 60),
            runCatching { LocalTime.parse(start) }.getOrDefault(DEFAULT.start),
            runCatching { LocalTime.parse(end) }.getOrDefault(DEFAULT.end),
        )
    }
}

/** Pure scheduling: when should the next water reminder fire? Null when reminders are off. */
object WaterSchedule {
    fun nextAt(now: Instant, zone: ZoneId, prefs: WaterPrefs, lastDrinkAt: Instant? = null): Instant? {
        if (!prefs.enabled || !prefs.end.isAfter(prefs.start)) return null
        val local = ZonedDateTime.ofInstant(now, zone)
        val windowStart = local.with(prefs.start).withSecond(0).withNano(0)
        val windowEnd = local.with(prefs.end).withSecond(0).withNano(0)
        // a recent drink resets the countdown; otherwise count from now
        val recentDrink = lastDrinkAt?.takeIf { !it.isAfter(now) && it.isAfter(now.minusSeconds(prefs.everyMin * 60L)) }
        val candidate = ZonedDateTime.ofInstant(recentDrink ?: now, zone).plusMinutes(prefs.everyMin.toLong())
        return when {
            local.isBefore(windowStart) -> windowStart.toInstant()
            candidate.isAfter(windowEnd) -> windowStart.plusDays(1).toInstant()
            else -> candidate.toInstant()
        }
    }

    fun inWindow(now: Instant, zone: ZoneId, prefs: WaterPrefs): Boolean {
        val t = ZonedDateTime.ofInstant(now, zone).toLocalTime()
        return prefs.enabled && !t.isBefore(prefs.start) && !t.isAfter(prefs.end)
    }
}
