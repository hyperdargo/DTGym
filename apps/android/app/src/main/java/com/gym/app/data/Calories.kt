package com.gym.app.data

import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Same estimate as the backend (wellness/training-insights.ts) and the website:
 * ~3 s per rep at MET 6, plus moving the load 0.6 m per rep at 20% efficiency; rest between sets at MET 2.5.
 */
object Calories {
    const val DEFAULT_BODY_KG = 70.0
    private const val WORK_MET = 6.0
    private const val REST_MET = 2.5
    private const val SEC_PER_REP = 3.0
    private const val ROM_M = 0.6
    private const val EFFICIENCY = 0.2
    private const val REST_SEC_PER_SET = 90.0

    fun perSet(weightKg: Double, reps: Int, bodyKg: Double): Double {
        val body = WORK_MET * bodyKg * (reps * SEC_PER_REP / 3600.0)
        val load = max(0.0, weightKg) * 9.81 * ROM_M * reps / EFFICIENCY / 4184.0
        return ((body + load) * 10).roundToInt() / 10.0
    }

    fun session(sets: List<LoggedSet>, bodyKg: Double): Int {
        val work = sets.sumOf { perSet(it.weightKg, it.reps, bodyKg) }
        val rest = REST_MET * bodyKg * (max(0, sets.size - 1) * REST_SEC_PER_SET / 3600.0)
        return (work + rest).roundToInt()
    }
}
