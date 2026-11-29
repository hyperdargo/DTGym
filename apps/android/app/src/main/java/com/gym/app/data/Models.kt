package com.gym.app.data

import org.json.JSONArray
import org.json.JSONObject

/** [ratings]: 1-5 per goal key (strength, muscle, fat_loss, endurance, fitness). */
data class Exercise(
    val id: String,
    val name: String,
    val muscleGroup: String,
    val equipment: String,
    val instructions: String,
    val kind: String = "",
    val ratings: Map<String, Int> = emptyMap(),
)

data class Video(val id: String, val youtubeId: String, val title: String, val status: String, val embeddable: Boolean?)

data class PlanExercise(val exerciseId: String, val sets: Int, val reps: Int, val targetWeightKg: Double?, val notes: String)

/** [swapped] = today uses a day the member picked via the coach (the trainer plan is unchanged). */
data class TodayWorkout(val dayName: String, val planName: String?, val title: String?, val focus: String?, val exercises: List<PlanExercise>, val swapped: Boolean = false)

/** A coach stream event. [dayOverride] is set when the coach proposed a one-day workout swap. */
data class CoachEvent(val type: String, val text: String?, val threadId: String?, val error: String?, val dayOverride: DayOverrideOffer? = null, val weeklyPlan: WeeklyPlanOffer? = null)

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

    fun exercise(o: JSONObject): Exercise {
        val r = o.optJSONObject("ratings")
        val ratings = r?.keys()?.asSequence()?.associateWith { r.optInt(it) }.orEmpty()
        return Exercise(o.getString("id"), o.getString("name"), o.optString("muscleGroup"), o.optString("equipment"), o.optString("instructions"), o.optString("kind"), ratings)
    }

    fun exerciseVideos(o: JSONObject): List<Video> = o.optJSONArray("videos")?.mapObjects(::video).orEmpty()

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
        val action = o.optJSONObject("action")
        return CoachEvent(o.optString("type"), o.optStringOrNull("text"), o.optStringOrNull("threadId"), o.optStringOrNull("error"), dayOverride(action), weeklyPlan(action))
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

    fun dayOverride(action: JSONObject?): DayOverrideOffer? =
        action?.takeIf { it.optString("type") == "day_override" }?.let { DayOverrideOffer(it.getString("overrideId"), it.optString("dayName"), it.optString("title")) }

    fun weeklyPlan(action: JSONObject?): WeeklyPlanOffer? {
        val a = action?.takeIf { it.optString("type") == "weekly_plan" } ?: return null
        return WeeklyPlanOffer(a.optString("name", "My weekly routine"), a.getJSONArray("schedule").mapObjects(::planDay), a.optBoolean("replacesTrainerPlan"))
    }

    fun planDay(d: JSONObject) = PlanDayDraft(
        d.getInt("dayOfWeek"), d.optString("title"), d.optString("focus", "general"),
        d.getJSONArray("exercises").mapObjects { PlanExercise(it.getString("exerciseId"), it.getInt("sets"), it.getInt("reps"), optDouble(it, "targetWeightKg"), it.optString("notes")) },
    )

    private fun optDouble(o: JSONObject, key: String): Double? = if (!o.has(key) || o.isNull(key)) null else o.optDouble(key)

    fun chatMessage(o: JSONObject): ChatHistoryMessage {
        val action = o.optJSONObject("meta")?.optJSONObject("action")
        return ChatHistoryMessage(o.optString("role") == "user", o.optString("content"), dayOverride(action), weeklyPlan(action))
    }

    fun week(o: JSONObject) = WeekView(
        o.optStringOrNull("planId"), o.optStringOrNull("planName"),
        o.getJSONArray("days").mapObjects { d ->
            WeekDay(
                d.getInt("dayOfWeek"), d.optString("dayName"), d.optBoolean("isToday"), d.optStringOrNull("title"),
                d.getJSONArray("exercises").mapObjects { WeekExercise(it.getString("exerciseId"), it.optString("name"), it.getInt("sets"), it.getInt("reps"), optDouble(it, "targetWeightKg")) },
            )
        },
    )

    fun suggestions(o: JSONObject) = Suggestions(
        o.optDouble("bodyKg", Calories.DEFAULT_BODY_KG), o.optBoolean("bodyKgMeasured"),
        o.getJSONArray("suggestions").mapObjects {
            Suggestion(it.getString("exerciseId"), it.optString("name"), it.getInt("sets"), it.getInt("reps"), optDouble(it, "weightKg"), it.optString("action"), it.optString("reason"), it.optBoolean("today"))
        },
    )

    fun session(o: JSONObject) = WorkoutSession(
        o.getString("id"),
        o.optJSONArray("sets")?.mapObjects { LoggedSet(it.getString("exerciseId"), it.optDouble("weightKg"), it.optInt("reps")) }.orEmpty(),
    )

    fun summary(o: JSONObject): WorkoutSummary {
        val r = o.getJSONObject("recorded")
        val cal = o.optJSONObject("calories")
        return WorkoutSummary(
            r.optInt("totalSets"), r.optDouble("totalVolumeKg"), r.optInt("durationMin"),
            r.optJSONArray("improvements")?.let { a -> (0 until a.length()).map { a.getString(it) } }.orEmpty(),
            cal?.optInt("kcal"), o.optJSONObject("message")?.optString("text")?.let(::plain),
        )
    }

    fun weekProgress(o: JSONObject): WeekProgress {
        val r = o.getJSONObject("recorded")
        return WeekProgress(r.optInt("sessions"), r.optInt("plannedSessions"), r.optInt("totalSets"), r.optDouble("totalVolumeKg"))
    }

    fun proposal(o: JSONObject) = RoutineProposal(o.optString("name"), o.getJSONArray("schedule").mapObjects(::planDay), plain(o.optString("text")), o.optBoolean("replacesTrainerPlan"))

    fun body(o: JSONObject): BodySummary {
        val profile = o.optJSONObject("profile")
        return BodySummary(
            consent = profile?.optBoolean("consent") ?: false,
            logs = o.optJSONArray("logs")?.mapObjects { WeightLog(it.getString("date"), it.getDouble("weightKg")) }.orEmpty(),
            changeKg = optDouble(o, "changeKg"),
            trendKgPerWeek = optDouble(o, "trendKgPerWeek"),
            bmi = o.optJSONObject("bmi")?.let { "${it.optDouble("value")} · ${it.optString("category")}" },
            careNote = o.optString("careNote"),
        )
    }
}

// ---- Training models ------------------------------------------------------------------------

data class WeekExercise(val exerciseId: String, val name: String, val sets: Int, val reps: Int, val targetWeightKg: Double?)
data class WeekDay(val dayOfWeek: Int, val dayName: String, val isToday: Boolean, val title: String?, val exercises: List<WeekExercise>)
data class WeekView(val planId: String?, val planName: String?, val days: List<WeekDay>)

/** One day of a routine about to be saved (also what the coach proposes). */
data class PlanDayDraft(val dayOfWeek: Int, val title: String, val focus: String, val exercises: List<PlanExercise>)
data class WeeklyPlanOffer(val name: String, val schedule: List<PlanDayDraft>, val replacesTrainerPlan: Boolean)
data class RoutineProposal(val name: String, val schedule: List<PlanDayDraft>, val text: String, val replacesTrainerPlan: Boolean)
data class RoutineAnswers(
    val gymDays: List<Int>,
    val trainingMonths: Int,
    val goal: String,
    val saveBodyStats: Boolean,
    val heightCm: Double? = null,
    val weightKg: Double? = null,
    val birthYear: Int? = null,
    val sex: String? = null,
)

data class Suggestion(val exerciseId: String, val name: String, val sets: Int, val reps: Int, val weightKg: Double?, val action: String, val reason: String, val today: Boolean)
data class Suggestions(val bodyKg: Double, val bodyKgMeasured: Boolean, val items: List<Suggestion>)

data class LoggedSet(val exerciseId: String, val weightKg: Double, val reps: Int)
data class WorkoutSession(val id: String, val sets: List<LoggedSet>)
data class WorkoutSummary(val totalSets: Int, val volumeKg: Double, val minutes: Int, val improvements: List<String>, val kcal: Int?, val message: String?)
data class WeekProgress(val sessions: Int, val planned: Int, val sets: Int, val volumeKg: Double)

data class WeightLog(val date: String, val weightKg: Double)
data class BodySummary(val consent: Boolean, val logs: List<WeightLog>, val changeKg: Double?, val trendKgPerWeek: Double?, val bmi: String?, val careNote: String)

data class ChatHistoryMessage(val fromMember: Boolean, val text: String, val dayOverride: DayOverrideOffer?, val weeklyPlan: WeeklyPlanOffer?)
