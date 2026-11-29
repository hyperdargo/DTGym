package com.gym.app

import com.gym.app.data.Parse
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.Instant

/** Shapes copied from the live backend responses. */
class WellnessParseTest {
    @Test fun visitsReadsStreakObjectAndActiveSession() {
        val v = Parse.visits(JSONObject("""{"active":{"id":"v1","checkInAt":"2026-11-29T05:00:00.000Z","elapsedSec":60},"todayMinutes":42,"weekMinutes":300,"monthMinutes":900,"totalHours":15.5,"visitCount":9,"streak":{"current":4,"best":11},"calendar":[]}"""))
        assertEquals(4, v.streak)
        assertEquals(11, v.bestStreak)
        assertEquals(Instant.parse("2026-11-29T05:00:00Z"), v.activeSince)
        assertEquals(42, v.todayMinutes)
        assertEquals(15.5, v.totalHours, 0.0001)
    }

    @Test fun visitsWithoutActiveSession() {
        val v = Parse.visits(JSONObject("""{"active":null,"todayMinutes":0,"weekMinutes":0,"totalHours":0,"streak":{"current":0,"best":0}}"""))
        assertNull(v.activeSince)
        assertEquals(0, v.streak)
    }

    @Test fun waterReadsTotalsPrefsAndLastDrink() {
        val w = Parse.water(JSONObject("""{"date":"2026-11-29","totalMl":750,"goalMl":3000,"percent":25,"glasses":3,"glassesGoal":12,
            "logs":[{"id":"a","ml":250,"at":"2026-11-29T03:00:00.000Z"},{"id":"b","ml":500,"at":"2026-11-29T04:30:00.000Z"}],
            "prefs":{"id":"m","waterGoalMl":3000,"remindersOn":false,"reminderEveryMin":60,"reminderStart":"07:30","reminderEnd":"22:00","heightCm":null},
            "nextReminderAt":null}"""))
        assertEquals(750, w.totalMl)
        assertEquals(12, w.glassesGoal)
        assertEquals(Instant.parse("2026-11-29T04:30:00Z"), w.lastDrinkAt)
        assertFalse(w.remindersOn)
        assertEquals(60, w.everyMin)
        assertEquals("07:30", w.start)
    }

    @Test fun coachMetaCarriesDayOverrideOffer() {
        val e = Parse.coachEvent("""{"type":"meta","threadId":"t1","intent":"adjust_day","source":"local","action":{"type":"day_override","overrideId":"o1","date":"2026-11-29","dayName":"Sunday","title":"Chest & Shoulders (your pick)"}}""")
        assertEquals("o1", e.dayOverride?.id)
        assertEquals("Sunday", e.dayOverride?.dayName)
        assertNull(Parse.coachEvent("""{"type":"meta","threadId":"t1","intent":"today","source":"local","action":null}""").dayOverride)
    }
}
