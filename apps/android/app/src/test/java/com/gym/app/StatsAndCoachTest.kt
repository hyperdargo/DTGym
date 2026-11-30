package com.gym.app

import com.gym.app.data.Parse
import com.gym.app.data.StatsMath
import com.gym.app.ui.components.embedUrl
import com.gym.app.ui.components.thumbnailUrl
import com.gym.app.ui.components.watchUrl
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Shapes copied from the backend's GET /api/stats and the coach's log_workout action. */
class StatsAndCoachTest {
    private val stats = """{"range":{"weeks":4,"from":"2026-11-01","to":"2026-11-29"},
        "streak":{"current":3,"best":5},"activeDays":9,
        "totals":{"sessions":9,"sets":120,"volumeKg":15300.5,"kcal":2100,"minutes":610},
        "previous":{"sessions":6,"sets":90,"volumeKg":12000,"kcal":1500,"minutes":400},
        "weekly":[{"weekStart":"2026-11-01","sessions":2,"sets":30,"volumeKg":3000,"kcal":500,"minutes":120},
                  {"weekStart":"2026-11-08","sessions":3,"sets":40,"volumeKg":5000,"kcal":700,"minutes":200}],
        "days":[{"date":"2026-11-28","sets":12,"minutes":60,"active":true,"restDay":false},
                {"date":"2026-11-29","sets":0,"minutes":0,"active":false,"restDay":true}],
        "muscles":[{"group":"legs","sets":40,"volumeKg":8000}],
        "records":[{"exerciseId":"e1","name":"Back Squat","muscleGroup":"legs","best":{"weightKg":80,"reps":11,"e1rmKg":109.3,"date":"2026-11-19"},"changePct":13,"sessions":4,"trend":[{"date":"2026-11-01","e1rmKg":96.7},{"date":"2026-11-19","e1rmKg":109.3}]}],
        "weight":{"logs":[{"date":"2026-11-02","weightKg":81.2},{"date":"2026-11-29","weightKg":80.4}],"startKg":83.8,"latestKg":80.4,"changeKg":-3.4,"rangeChangeKg":-0.8,"minKg":80.2,"maxKg":83.5},
        "bodyKg":80.4,"bodyKgMeasured":true}"""

    @Test fun parsesStatsOverview() {
        val s = Parse.stats(JSONObject(stats))
        assertEquals(4, s.weeks)
        assertEquals(3, s.streak)
        assertEquals(5, s.bestStreak)
        assertEquals(15300.5, s.totals.volumeKg, 0.001)
        assertEquals(6, s.previous.sessions)
        assertEquals(2, s.weekly.size)
        assertEquals(5000.0, s.weekly[1].totals.volumeKg, 0.001)
        assertTrue(s.days[1].restDay)
        assertEquals("legs", s.muscles.single().group)
        val r = s.records.single()
        assertEquals(109.3, r.e1rmKg, 0.001)
        assertEquals(13.0, r.changePct!!, 0.001)
        assertEquals(listOf(96.7, 109.3), r.trend)
        assertEquals(-3.4, s.weight!!.changeKg!!, 0.001)
        assertEquals(2, s.weight!!.logs.size)
    }

    @Test fun parsesAchievementsAndBmi() {
        val o = JSONObject(stats)
        o.getJSONObject("weight").put("bmi", JSONObject().put("value", 25.4).put("category", "Overweight"))
        o.put("achievements", JSONObject("""{"unlocked":1,"total":23,"points":1,"maxPoints":85,"rank":"Rookie","nextRank":{"name":"Regular","points":5},"nextUp":"ten_down",
            "items":[{"id":"logbook","tier":"spark","icon":"log","name":"Logbook","desc":"d","value":1,"target":1,"unlocked":true},
                     {"id":"ten_down","tier":"forge","icon":"count","name":"Ten Down","desc":"d","value":4,"target":10,"unlocked":false}]}"""))
        val s = Parse.stats(o)
        assertEquals(25.4, s.weight!!.bmi!!, 0.001)
        val a = s.achievements!!
        assertEquals("Rookie", a.rank)
        assertEquals(5, a.nextRankPoints)
        assertEquals("ten_down", a.nextUp)
        assertEquals(4.0, a.items[1].value, 0.001)
        assertNull(Parse.stats(JSONObject(stats)).achievements)
        assertEquals(0.416f, com.gym.app.ui.screens.bmiFraction(25.4), 0.001f)
        assertEquals(1f, com.gym.app.ui.screens.bmiFraction(55.0), 0.001f)
        assertEquals("10,000", com.gym.app.ui.screens.fmtCount(10000.0).replace(' ', ','))
    }

    @Test fun statsWithoutWeightConsent() {
        val s = Parse.stats(JSONObject(stats).put("weight", JSONObject.NULL))
        assertNull(s.weight)
    }

    @Test fun heatLevelsAreQuartiles() {
        assertEquals(listOf(0, 0, 0), StatsMath.heatLevels(listOf(0, 0, 0)))
        val l = StatsMath.heatLevels(listOf(0, 1, 5, 10, 20, 40))
        assertEquals(0, l[0])
        assertEquals(4, l[5])
        assertTrue(l.zipWithNext().all { (a, b) -> a <= b })
    }

    @Test fun changeAndFormatting() {
        assertEquals(50, StatsMath.changePct(9.0, 6.0))
        assertEquals(-25, StatsMath.changePct(3.0, 4.0))
        assertNull(StatsMath.changePct(3.0, 0.0))
        assertEquals("153K", StatsMath.compact(153_000.0))
        assertEquals("4.1K", StatsMath.compact(4138.0))
        assertEquals("37", StatsMath.compact(37.0))
        assertEquals(20_000.0, StatsMath.niceMax(17_900.0), 0.001)
        assertEquals(40.0, StatsMath.niceMax(37.0), 0.001)
        assertEquals("Nov 29", StatsMath.shortDate("2026-11-29"))
        assertEquals("1.2 h", StatsMath.hours(74))
        assertEquals("45 min", StatsMath.hours(45))
    }

    @Test fun parsesCoachLogWorkoutOffer() {
        val event = """{"type":"meta","threadId":"t1","action":{"type":"log_workout","date":"2026-11-29","dayName":"Sunday","title":"Chest","minutes":74,
            "exercises":[{"exerciseId":"e1","name":"Bench Press","sets":3,"reps":10,"weightKg":50}]}}"""
        val offer = Parse.coachEvent(event).logWorkout
        assertNotNull(offer)
        assertEquals(74, offer!!.minutes)
        assertEquals("2026-11-29", offer.date)
        assertEquals(3, offer.exercises.single().sets)
        assertNull(Parse.coachEvent("""{"type":"meta","action":{"type":"weekly_plan","schedule":[]}}""").logWorkout)
        val noTime = Parse.logWorkout(JSONObject(event).getJSONObject("action").put("minutes", JSONObject.NULL))
        assertNull(noTime!!.minutes)
    }

    @Test fun todayCarriesWorkoutsAlreadyDone() {
        val t = Parse.today(JSONObject("""{"date":"2026-11-29","dayName":"Sunday","planId":"p","planName":"Mine","day":null,"override":null,
            "done":[{"sessionId":"s1","title":"Chest & Triceps","sets":15,"kcal":180,"notes":"","exercises":[{"exerciseId":"e1","name":"Pec Deck Fly","sets":3,"reps":12,"weightKg":0}]}]}"""))
        assertEquals(15, t.done.single().sets)
        assertEquals(listOf("Pec Deck Fly"), t.done.single().exercises)
        assertTrue(Parse.today(JSONObject("""{"dayName":"Monday","day":null}""")).done.isEmpty())
    }

    @Test fun youtubeUrlsAreOfficialAndValidated() {
        assertEquals(
            "https://www.youtube-nocookie.com/embed/abc123XYZ_-?autoplay=1&playsinline=1&rel=0&origin=https://gym.example",
            embedUrl("abc123XYZ_-", null, "https://gym.example"),
        )
        assertNull(embedUrl("bad id!", null, "https://gym.example"))
        assertEquals("https://www.youtube.com/watch?v=abc123XYZ_-", watchUrl("abc123XYZ_-", null))
        assertEquals("https://img.youtube.com/vi/abc123XYZ_-/hqdefault.jpg", thumbnailUrl("abc123XYZ_-"))
        assertNull(thumbnailUrl("<script>"))
    }
}
