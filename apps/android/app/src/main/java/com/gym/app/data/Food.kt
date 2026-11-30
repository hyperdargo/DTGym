package com.gym.app.data

import org.json.JSONObject
import java.time.LocalDate
import kotlin.math.roundToInt

// Optional food log (GET/POST/DELETE /api/food, PUT /api/food/consent). Same shapes as the website.

data class FoodEntry(val id: String, val date: String, val meal: String, val name: String, val kcal: Int)
data class MealTotal(val meal: String, val kcal: Int, val items: List<FoodEntry>)
data class CalorieTarget(val kcal: Int, val restingKcal: Int, val maintenanceKcal: Int, val adjustment: Int, val basis: List<String>)
data class FoodDayKcal(val date: String, val kcal: Int)

data class FoodDay(
    val consent: Boolean, val date: String, val today: String, val meals: List<MealTotal>,
    val eatenKcal: Int, val burnedKcal: Int, val workouts: Int,
    val target: CalorieTarget?, val missing: List<String>, val targetNote: String?, val remainingKcal: Int?,
    val week: List<FoodDayKcal>, val careNote: String,
)

object FoodMath {
    val MEALS = listOf("breakfast", "lunch", "dinner", "snack")
    val LABELS = mapOf("breakfast" to "Breakfast", "lunch" to "Lunch", "dinner" to "Dinner", "snack" to "Snacks")
    const val BACK_DAYS = 30L // same limit as the backend

    fun canStep(date: String, dir: Long, today: String): Boolean {
        val to = LocalDate.parse(date).plusDays(dir)
        val t = LocalDate.parse(today)
        return !to.isAfter(t) && !to.isBefore(t.minusDays(BACK_DAYS))
    }

    /** Percent of the allowance (target plus workout burn) eaten, or null without a target. */
    fun progress(eaten: Int, target: Int?, burned: Int): Int? {
        if (target == null) return null
        val allowance = target + burned
        return if (allowance > 0) (eaten * 100.0 / allowance).roundToInt() else null
    }

    /** Client-side check before sending; null = fine. */
    fun validate(name: String, kcal: String): String? = when {
        name.isBlank() -> "Name the food."
        name.trim().length > 80 -> "Keep the name under 80 characters."
        kcal.toIntOrNull()?.let { it in 0..5000 } != true -> "Calories must be a whole number from 0 to 5000."
        else -> null
    }
}

object FoodParse {
    private fun strings(o: JSONObject, key: String): List<String> = o.optJSONArray(key)?.let { a -> (0 until a.length()).map { a.getString(it) } }.orEmpty()

    fun day(o: JSONObject): FoodDay {
        val burned = o.optJSONObject("burned")
        return FoodDay(
            consent = o.optBoolean("consent"),
            date = o.getString("date"),
            today = o.optString("today", o.getString("date")),
            meals = o.optJSONArray("meals")?.mapObjects { m ->
                MealTotal(m.getString("meal"), m.optInt("kcal"), m.optJSONArray("items")?.mapObjects {
                    FoodEntry(it.getString("id"), it.optString("date"), it.optString("meal"), it.optString("name"), it.optInt("kcal"))
                }.orEmpty())
            }.orEmpty(),
            eatenKcal = o.optInt("eatenKcal"),
            burnedKcal = burned?.optInt("kcal") ?: 0,
            workouts = burned?.optInt("workouts") ?: 0,
            target = o.optJSONObject("target")?.let {
                CalorieTarget(it.getInt("kcal"), it.optInt("restingKcal"), it.optInt("maintenanceKcal"), it.optInt("adjustment"), strings(it, "basis"))
            },
            missing = strings(o, "missing"),
            targetNote = if (o.isNull("targetNote")) null else o.optString("targetNote").takeIf { it.isNotBlank() },
            remainingKcal = if (o.isNull("remainingKcal") || !o.has("remainingKcal")) null else o.getInt("remainingKcal"),
            week = o.optJSONArray("week")?.mapObjects { FoodDayKcal(it.getString("date"), it.optInt("kcal")) }.orEmpty(),
            careNote = o.optString("careNote"),
        )
    }
}
