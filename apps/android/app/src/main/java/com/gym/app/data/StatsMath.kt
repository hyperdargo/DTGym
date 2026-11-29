package com.gym.app.data

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.pow
import kotlin.math.roundToInt

/** Pure helpers behind the Progress charts, shared with the website's rules. */
object StatsMath {
    /** Quartile buckets 0..4 for the activity grid: 0 = nothing, 4 = the busiest days. */
    fun heatLevels(values: List<Int>): List<Int> {
        val positive = values.filter { it > 0 }.sorted()
        if (positive.isEmpty()) return values.map { 0 }
        val q = { p: Double -> positive[((positive.size - 1) * p).roundToInt()] }
        val (q1, q2, q3) = Triple(q(0.25), q(0.5), q(0.75))
        return values.map { v ->
            when {
                v <= 0 -> 0
                v <= q1 -> 1
                v <= q2 -> 2
                v <= q3 -> 3
                else -> 4
            }
        }
    }

    /** Whole-percent change against the previous period; null when there was nothing before. */
    fun changePct(now: Double, before: Double): Int? = if (before > 0) ((now - before) / before * 100).roundToInt() else null

    /** 1 234 → "1.2K", 153 000 → "153K". */
    fun compact(n: Double): String = when {
        abs(n) >= 1_000_000 -> trim(n / 1_000_000) + "M"
        abs(n) >= 10_000 -> (n / 1000).roundToInt().toString() + "K"
        abs(n) >= 1000 -> trim(n / 1000) + "K"
        else -> trim(n)
    }

    private fun trim(x: Double): String {
        val r = (x * 10).roundToInt() / 10.0
        return if (r % 1.0 == 0.0) r.toInt().toString() else r.toString()
    }

    /** A round ceiling for a chart axis: 17 900 → 20 000, 37 → 40. */
    fun niceMax(max: Double): Double {
        if (max <= 0) return 1.0
        val mag = 10.0.pow(kotlin.math.floor(log10(max)))
        return listOf(1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 6.0, 8.0, 10.0).first { it * mag >= max } * mag
    }

    private val SHORT = DateTimeFormatter.ofPattern("MMM d", Locale.ENGLISH)

    fun shortDate(iso: String): String = runCatching { LocalDate.parse(iso.take(10)).format(SHORT) }.getOrDefault(iso)

    fun hours(minutes: Int): String = if (minutes >= 60) "${(minutes / 6.0).roundToInt() / 10.0} h" else "$minutes min"
}
