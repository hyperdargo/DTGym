package com.gym.app.data

import org.json.JSONArray
import org.json.JSONObject

data class Track(
    val id: String,
    val title: String,
    val artist: String,
    val category: String,
    val durationSec: Int?,
    val mimeType: String,
    val sizeBytes: Long,
)

data class PlaylistSummary(val id: String, val name: String, val category: String?, val workoutFocus: String?)

/** One playable entry. YouTube entries are never handed to the native player. */
sealed interface PlaybackEntry {
    data class Native(val track: Track, val url: String) : PlaybackEntry
    data class YouTube(val youtubePlaylistId: String, val notice: String) : PlaybackEntry
}

data class Exercise(val id: String, val name: String, val muscleGroup: String, val equipment: String, val instructions: String)

data class Video(val id: String, val youtubeId: String, val title: String, val status: String, val embeddable: Boolean?)

data class PlanExercise(val exerciseId: String, val sets: Int, val reps: Int, val targetWeightKg: Double?, val notes: String)

/** [swapped] = today uses a day the member picked via the coach (the trainer plan is unchanged). */
data class TodayWorkout(val dayName: String, val planName: String?, val title: String?, val focus: String?, val exercises: List<PlanExercise>, val swapped: Boolean = false)

/** A coach stream event. [dayOverride] is set when the coach proposed a one-day workout swap. */
data class CoachEvent(val type: String, val text: String?, val threadId: String?, val error: String?, val dayOverride: DayOverrideOffer? = null)

data class DayOverrideOffer(val id: String, val dayName: String, val title: String)

data class WaterToday(
    val totalMl: Int,
    val goalMl: Int,
    val glasses: Int,
    val glassesGoal: Int,
    val lastDrinkAt: java.time.Instant?,
    val remindersOn: Boolean,
    val everyMin: Int,
    val start: String,
    val end: String,
)

/** Weekly body check-in state from GET /api/body. Null quiet hours = none set. */
data class BodyCheckIn(
    val consent: Boolean,
    val due: Boolean,
    val nextDue: java.time.LocalDate?,
    val quietStart: String?,
    val quietEnd: String?,
    val prompt: String,
    val careNote: String,
    val latestKg: Double?,
)

/** Result of a weigh-in: the coach's message and, if it tuned a day, a one-tap offer. */
data class BodyAdjustmentOffer(val message: String, val offer: DayOverrideOffer?)

data class VisitSummary(val activeSince: java.time.Instant?, val todayMinutes: Int, val weekMinutes: Int, val totalHours: Double, val streak: Int, val bestStreak: Int)

internal fun JSONObject.optStringOrNull(key: String): String? = if (!has(key) || isNull(key)) null else optString(key)

internal inline fun <T> JSONArray.mapObjects(fn: (JSONObject) -> T): List<T> = (0 until length()).map { fn(getJSONObject(it)) }

/** The signed-in account. Staff (admins and trainers) also get the admin dashboard tab. */
data class Me(val id: String, val name: String, val email: String, val role: String) {
    val isStaff: Boolean get() = role == "GYM_ADMIN" || role == "SUPER_ADMIN" || role == "TRAINER"
}

object Parse {
    fun me(o: JSONObject) = Me(
        id = o.getString("id"),
        name = o.optString("name"),
        email = o.optString("email"),
        role = o.optString("role", "MEMBER"),
    )

    fun track(o: JSONObject) = Track(
        id = o.getString("id"),
        title = o.getString("title"),
        artist = o.optString("artist"),
        category = o.optString("category"),
        durationSec = if (!o.has("durationSec") || o.isNull("durationSec")) null else o.optInt("durationSec"),
        mimeType = o.optString("mimeType", "audio/mpeg"),
        sizeBytes = o.optLong("sizeBytes"),
    )

    fun exercise(o: JSONObject) =
        Exercise(o.getString("id"), o.getString("name"), o.optString("muscleGroup"), o.optString("equipment"), o.optString("instructions"))

    fun video(o: JSONObject) = Video(
        o.getString("id"),
        o.getString("youtubeId"),
        o.optString("title"),
        o.optString("status"),
        if (!o.has("embeddable") || o.isNull("embeddable")) null else o.optBoolean("embeddable"),
    )

    fun today(o: JSONObject): TodayWorkout {
        val day = if (!o.has("day") || o.isNull("day")) null else o.getJSONObject("day")
        val exercises = day?.getJSONArray("exercises")?.mapObjects {
            PlanExercise(
                it.getString("exerciseId"),
                it.getInt("sets"),
                it.getInt("reps"),
                if (it.isNull("targetWeightKg")) null else it.getDouble("targetWeightKg"),
                it.optString("notes"),
            )
        } ?: emptyList()
        return TodayWorkout(o.optString("dayName"), o.optStringOrNull("planName"), day?.optString("title"), day?.optString("focus"), exercises, o.optJSONObject("override") != null)
    }

    fun coachEvent(json: String): CoachEvent {
        val o = JSONObject(json)
        val action = o.optJSONObject("action")?.takeIf { it.optString("type") == "day_override" }
        val offer = action?.let { DayOverrideOffer(it.getString("overrideId"), it.optString("dayName"), it.optString("title")) }
        return CoachEvent(o.optString("type"), o.optStringOrNull("text"), o.optStringOrNull("threadId"), o.optStringOrNull("error"), offer)
    }

    private fun instant(o: JSONObject?, key: String): java.time.Instant? =
        o?.optStringOrNull(key)?.let { runCatching { java.time.Instant.parse(it) }.getOrNull() }

    fun water(o: JSONObject): WaterToday {
        val prefs = o.optJSONObject("prefs")
        val logs = o.optJSONArray("logs")
        val last = if (logs != null && logs.length() > 0) instant(logs.getJSONObject(logs.length() - 1), "at") else null
        return WaterToday(
            o.optInt("totalMl"), o.optInt("goalMl", 3000), o.optInt("glasses"), o.optInt("glassesGoal", 12), last,
            prefs?.optBoolean("remindersOn", true) ?: true,
            prefs?.optInt("reminderEveryMin", 90) ?: 90,
            prefs?.optString("reminderStart", "08:00") ?: "08:00",
            prefs?.optString("reminderEnd", "21:00") ?: "21:00",
        )
    }

    fun visits(o: JSONObject) = VisitSummary(
        instant(o.optJSONObject("active"), "checkInAt"),
        o.optInt("todayMinutes"), o.optInt("weekMinutes"), o.optDouble("totalHours", 0.0),
        // the API returns streak as { current, best }
        o.optJSONObject("streak")?.optInt("current") ?: o.optInt("streak"),
        o.optJSONObject("streak")?.optInt("best") ?: 0,
    )

    fun bodyCheckIn(o: JSONObject): BodyCheckIn {
        val c = o.optJSONObject("checkIn") ?: o
        val quiet = c.optJSONObject("quietHours")
        return BodyCheckIn(
            c.optBoolean("consent"), c.optBoolean("due"),
            c.optStringOrNull("nextDue")?.let { runCatching { java.time.LocalDate.parse(it) }.getOrNull() },
            quiet?.optStringOrNull("start"), quiet?.optStringOrNull("end"),
            c.optString("prompt", "Weekly check-in: what do you weigh today?"),
            o.optString("careNote", c.optString("careNote")),
            o.optJSONObject("latest")?.optDouble("weightKg"),
        )
    }

    /** Coach markdown to plain text for a Compose Text. */
    internal fun plain(md: String): String = md.replace("**", "").replace(Regex("(?m)^> ?"), "").replace(Regex("_\\((.*?)\\)_"), "($1)")

    fun bodyAdjustment(o: JSONObject?): BodyAdjustmentOffer? {
        if (o == null) return null
        val ov = o.optJSONObject("override")
        val offer = ov?.let {
            val day = runCatching { java.time.LocalDate.parse(it.getString("date")).dayOfWeek.getDisplayName(java.time.format.TextStyle.FULL, java.util.Locale.ENGLISH) }.getOrDefault("")
            DayOverrideOffer(it.getString("id"), day, it.optString("title"))
        }
        return BodyAdjustmentOffer(plain(o.optString("message")), offer)
    }
}
