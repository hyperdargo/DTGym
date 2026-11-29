package com.gym.app

import com.gym.app.data.Calories
import com.gym.app.data.Exercise
import com.gym.app.data.LoggedSet
import com.gym.app.data.Parse
import com.gym.app.data.WeightLog
import com.gym.app.ui.screens.DraftDay
import com.gym.app.ui.screens.DraftRow
import com.gym.app.ui.screens.PlanDraft
import com.gym.app.ui.screens.filterExercises
import com.gym.app.ui.screens.weeklyRows
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.json.JSONObject

class TrainingToolsTest {
    @Test fun caloriesMatchBackendNumbers() {
        // 20 kg x 12 reps at 70 kg body weight: backend gives 5.9 kcal per set, 16 kcal for two sets with rest.
        assertEquals(5.9, Calories.perSet(20.0, 12, 70.0), 0.001)
        assertEquals(16, Calories.session(List(2) { LoggedSet("e", 20.0, 12) }, 70.0))
        assertEquals(0, Calories.session(emptyList(), 70.0))
    }

    private val bench = Exercise("b", "Bench Press", "chest", "barbell", "", "compound", mapOf("strength" to 5, "endurance" to 2))
    private val fly = Exercise("f", "Cable Fly", "chest", "cable", "", "isolation", mapOf("strength" to 2, "endurance" to 4))
    private val squat = Exercise("s", "Back Squat", "legs", "barbell", "", "compound", mapOf("strength" to 5))

    @Test fun filterByGroupQueryAndGoal() {
        val all = listOf(squat, fly, bench)
        assertEquals(listOf("b", "f"), filterExercises(all, "", "chest", "strength").map { it.id })
        assertEquals(listOf("f", "b"), filterExercises(all, "", "chest", "endurance").map { it.id })
        assertEquals(listOf("s", "b"), filterExercises(all, "BARBELL", null, null).map { it.id }.sortedDescending())
    }

    @Test fun planDraftBuildsScheduleAndRejectsBadRows() {
        val ex = listOf(bench, squat).associateBy { it.id }
        val days = listOf(
            DraftDay(1, false, "", listOf(DraftRow(1, "b", "3", "10", "40"))),
            DraftDay(2, true, "", emptyList()),
            DraftDay(3, false, "Leg day", listOf(DraftRow(2, "s", "5", "5", ""))),
        )
        val ok = PlanDraft.toSchedule(days, ex).getOrThrow()
        assertEquals(2, ok.size)
        assertEquals("Chest", ok[0].title)
        assertEquals(40.0, ok[0].exercises[0].targetWeightKg!!, 0.0)
        assertNull(ok[1].exercises[0].targetWeightKg)

        assertTrue(PlanDraft.toSchedule(listOf(DraftDay(1, false, "", listOf(DraftRow(1, "b", "0", "10", "")))), ex).isFailure)
        assertTrue(PlanDraft.toSchedule(listOf(DraftDay(1, false, "", emptyList())), ex).isFailure)
        assertTrue(PlanDraft.toSchedule(listOf(DraftDay(1, true, "", emptyList())), ex).isFailure)
    }

    @Test fun weeklyRowsAverageNewestFirst() {
        // 2026-11-22 and 2026-11-29 are Sundays.
        val rows = weeklyRows(listOf(WeightLog("2026-11-23", 80.0), WeightLog("2026-11-25", 81.0), WeightLog("2026-11-29", 79.5)))
        assertEquals(listOf("2026-11-29", "2026-11-22"), rows.map { it.weekOf })
        assertEquals(80.5, rows[1].avgKg, 0.001)
        assertEquals(-1.0, rows[0].deltaKg!!, 0.001)
        assertNull(rows[1].deltaKg)
    }

    @Test fun exerciseVideosReadsObjectResponse() {
        // The endpoint returns {exercise, videos}; reading it as an array crashed the app before 1.3.0.
        val v = Parse.exerciseVideos(JSONObject("""{"exercise":{"id":"b"},"videos":[{"id":"v1","youtubeId":"abc123","title":"How to bench","status":"available","embeddable":true}]}"""))
        assertEquals(listOf("abc123"), v.map { it.youtubeId })
    }
}
