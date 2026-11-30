package com.gym.app

import com.gym.app.data.FoodMath
import com.gym.app.data.FoodParse
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Shapes copied from the backend's GET /api/food. */
class FoodTest {
    private val on = """{"consent":true,"date":"2026-11-30","today":"2026-11-30",
        "meals":[{"meal":"breakfast","kcal":400,"items":[{"id":"f1","date":"2026-11-30","meal":"breakfast","name":"Eggs","kcal":400,"at":"2026-11-30T08:00:00Z"}]},
                 {"meal":"lunch","kcal":0,"items":[]},{"meal":"dinner","kcal":0,"items":[]},{"meal":"snack","kcal":0,"items":[]}],
        "eatenKcal":400,"burned":{"kcal":150,"workouts":1},
        "target":{"kcal":1820,"restingKcal":1780,"maintenanceKcal":2140,"adjustment":-320,"basis":["Resting burn about 1780 kcal."]},
        "missing":[],"targetNote":null,"remainingKcal":1570,
        "week":[{"date":"2026-11-29","kcal":0},{"date":"2026-11-30","kcal":400}],"careNote":"Talk to a registered dietitian."}"""

    private val off = """{"consent":false,"date":"2026-11-30","today":"2026-11-30","meals":[],"eatenKcal":0,"burned":{"kcal":0,"workouts":0},
        "target":null,"missing":[],"targetNote":null,"remainingKcal":null,"week":[],"careNote":"care"}"""

    @Test fun parsesADayWithATarget() {
        val d = FoodParse.day(JSONObject(on))
        assertTrue(d.consent)
        assertEquals(4, d.meals.size)
        assertEquals("Eggs", d.meals[0].items.single().name)
        assertEquals(150, d.burnedKcal)
        assertEquals(1, d.workouts)
        assertEquals(1820, d.target?.kcal)
        assertEquals(-320, d.target?.adjustment)
        assertEquals(1570, d.remainingKcal)
        assertNull(d.targetNote)
        assertEquals(400, d.week.last().kcal)
    }

    @Test fun parsesOffAndMissingTarget() {
        val d = FoodParse.day(JSONObject(off))
        assertFalse(d.consent)
        assertNull(d.target)
        assertNull(d.remainingKcal)
        val missing = FoodParse.day(JSONObject(off.replace("\"missing\":[]", "\"missing\":[\"height\",\"birth year\"]").replace("\"targetNote\":null", "\"targetNote\":\"No calorie target under 18.\"")))
        assertEquals(listOf("height", "birth year"), missing.missing)
        assertNotNull(missing.targetNote)
    }

    @Test fun stepsDaysAndMeasuresProgress() {
        assertFalse(FoodMath.canStep("2026-11-30", 1, "2026-11-30"))
        assertTrue(FoodMath.canStep("2026-11-30", -1, "2026-11-30"))
        assertFalse(FoodMath.canStep("2026-10-31", -1, "2026-11-30"))
        assertEquals(50, FoodMath.progress(1000, 1800, 200))
        assertNull(FoodMath.progress(1000, null, 200))
    }

    @Test fun validatesBeforeSending() {
        assertNull(FoodMath.validate("Banana", "105"))
        assertEquals("Name the food.", FoodMath.validate("  ", "105"))
        assertNotNull(FoodMath.validate("Cake", "9000"))
        assertNotNull(FoodMath.validate("Cake", ""))
    }
}
