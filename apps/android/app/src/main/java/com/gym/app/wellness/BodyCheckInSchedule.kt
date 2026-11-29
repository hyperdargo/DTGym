package com.gym.app.wellness

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId

/** When to nudge for the weekly weigh-in (pure, unit-tested). */
object BodyCheckInSchedule {
    val DEFAULT_TIME: LocalTime = LocalTime.of(10, 0)

    private fun parse(t: String?): LocalTime? = t?.let { runCatching { LocalTime.parse(it) }.getOrNull() }

    /** True when [t] falls inside quiet hours (which may wrap past midnight). */
    fun inQuiet(t: LocalTime, start: String?, end: String?): Boolean {
        val s = parse(start) ?: return false
        val e = parse(end) ?: return false
        return if (s <= e) t >= s && t < e else t >= s || t < e
    }

    /**
     * 10:00 on the due date (moved to the end of quiet hours if needed). If that is already past,
     * the same time tomorrow, so an overdue check-in nudges once rather than right away at night.
     */
    fun nextAt(now: Instant, zone: ZoneId, nextDue: LocalDate, quietStart: String?, quietEnd: String?): Instant {
        val time = if (inQuiet(DEFAULT_TIME, quietStart, quietEnd)) parse(quietEnd) ?: DEFAULT_TIME else DEFAULT_TIME
        var at = nextDue.atTime(time).atZone(zone).toInstant()
        if (!at.isAfter(now)) at = LocalDate.ofInstant(now, zone).plusDays(1).atTime(time).atZone(zone).toInstant()
        return at
    }
}
