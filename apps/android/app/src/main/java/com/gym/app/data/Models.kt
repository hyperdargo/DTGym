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
data class TodayWorkout(val dayName: String, val planName: String?, val title: String?, val focus: String?, val exercises: List<PlanExercise>, val swapped: Boolean = false, val done: List<DoneWorkout> = emptyList(), val tomorrow: String? = null)

/** A workout already finished today (logged live or saved from the coach). */
data class DoneWorkout(val title: String, val sets: Int, val kcal: Int, val exercises: List<String>)

/** A coach stream event. [dayOverride] is set when the coach proposed a one-day workout swap. */
data class CoachEvent(val type: String, val text: String?, val threadId: String?, val error: String?, val dayOverride: DayOverrideOffer? = null, val weeklyPlan: WeeklyPlanOffer? = null, val logWorkout: LogWorkoutOffer? = null, val schedule: ScheduleChangeOffer? = null, val agent: List<AgentAction>? = null)

/**
 * A change the coach made or proposed with its tools. [status]: proposed (Apply / No thanks), applied
 * (Undo when [canUndo]), undone, rejected, failed or expired. [effect] "destructive" asks with "Yes, do it".
 */
data class AgentAction(val id: String, val summary: String, val effect: String, val status: String, val autoApplied: Boolean, val canUndo: Boolean, val error: String?)

/** One date in a coach schedule change. [was] null means it was a rest day. */
data class ScheduleChangeDay(val date: String, val dayName: String, val rest: Boolean, val title: String, val was: String?)

/**
 * A rest/sick day, shift, move or swap the coach proposed. [status] is "proposed" (Apply / No thanks),
 * "applied" (a "yes" in chat already applied it: show Undo) or "undone".
 */
data class ScheduleChangeOffer(val ids: List<String>, val status: String, val sick: Boolean, val changes: List<ScheduleChangeDay>)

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
        return TodayWorkout(o.optString("dayName"), o.optStringOrNull("planName"), day?.optString("title"), day?.optString("focus"), exercises, o.optJSONObject("override") != null,
            o.optJSONArray("done")?.mapObjects { d -> DoneWorkout(d.optString("title"), d.optInt("sets"), d.optInt("kcal"), d.optJSONArray("exercises")?.mapObjects { it.optString("name") }.orEmpty()) }.orEmpty(),
            o.optStringOrNull("tomorrow"))
    }

    fun coachEvent(json: String): CoachEvent {
        val o = JSONObject(json)
        // Tool changes arrive on the final "done" event (the reply), the rest on "meta".
        val action = o.optJSONObject("action") ?: o.optJSONObject("reply")?.optJSONObject("action")
        return CoachEvent(o.optString("type"), o.optStringOrNull("text"), o.optStringOrNull("threadId"), o.optStringOrNull("error"), dayOverride(action), weeklyPlan(action), logWorkout(action), scheduleChange(action), agentActions(action))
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

    fun agentAction(o: JSONObject) = AgentAction(
        o.getString("id"), o.optString("summary"), o.optString("effect", "write"), o.optString("status", "proposed"),
        o.optBoolean("autoApplied"), o.optBoolean("canUndo"), o.optStringOrNull("error"),
    )

    fun agentActions(action: JSONObject?): List<AgentAction>? {
        val a = action?.takeIf { it.optString("type") == "agent_actions" } ?: return null
        return a.optJSONArray("items")?.mapObjects(::agentAction)?.takeIf { it.isNotEmpty() }
    }

    fun scheduleChange(action: JSONObject?): ScheduleChangeOffer? {
        val a = action?.takeIf { it.optString("type") == "schedule_change" } ?: return null
        val ids = a.optJSONArray("overrideIds")?.let { arr -> (0 until arr.length()).map { arr.getString(it) } }.orEmpty()
        if (ids.isEmpty()) return null
        val changes = a.optJSONArray("changes")?.mapObjects {
            ScheduleChangeDay(it.getString("date"), it.optString("dayName"), it.optBoolean("rest"), it.optString("title"), it.optStringOrNull("was"))
        }.orEmpty()
        return ScheduleChangeOffer(ids, a.optString("status", "proposed"), a.optBoolean("sick"), changes)
    }

    fun weeklyPlan(action: JSONObject?): WeeklyPlanOffer? {
        val a = action?.takeIf { it.optString("type") == "weekly_plan" } ?: return null
        return WeeklyPlanOffer(a.optString("name", "My weekly routine"), a.getJSONArray("schedule").mapObjects(::planDay), a.optBoolean("replacesTrainerPlan"))
    }

    /** The coach's "save the workout you did" offer; nothing is saved until the member taps Save. */
    fun logWorkout(action: JSONObject?): LogWorkoutOffer? {
        val a = action?.takeIf { it.optString("type") == "log_workout" } ?: return null
        val exercises = a.optJSONArray("exercises")?.mapObjects {
            LoggedExerciseDraft(it.getString("exerciseId"), it.optString("name"), it.getInt("sets"), it.getInt("reps"), it.optDouble("weightKg", 0.0))
        }.orEmpty()
        if (exercises.isEmpty()) return null
        return LogWorkoutOffer(a.getString("date"), a.optString("dayName"), a.optString("title"), if (a.isNull("minutes")) null else a.optInt("minutes"), exercises, if (!a.has("cardioMinutes") || a.isNull("cardioMinutes")) null else a.optInt("cardioMinutes"), a.optBoolean("replace"))
    }

    fun stats(o: JSONObject): StatsOverview {
        fun totals(t: JSONObject) = StatTotals(t.optInt("sessions"), t.optInt("sets"), t.optDouble("volumeKg", 0.0), t.optInt("kcal"), t.optInt("minutes"))
        val s = o.getJSONObject("streak")
        val w = o.optJSONObject("weight")
        return StatsOverview(
            weeks = o.optJSONObject("range")?.optInt("weeks") ?: 12,
            streak = s.optInt("current"), bestStreak = s.optInt("best"), activeDays = o.optInt("activeDays"),
            totals = totals(o.getJSONObject("totals")), previous = totals(o.getJSONObject("previous")),
            weekly = o.getJSONArray("weekly").mapObjects { WeekStat(it.getString("weekStart"), totals(it)) },
            days = o.getJSONArray("days").mapObjects { DayStat(it.getString("date"), it.optInt("sets"), it.optInt("minutes"), it.optBoolean("active"), it.optBoolean("restDay")) },
            muscles = o.getJSONArray("muscles").mapObjects { MuscleStat(it.getString("group"), it.optInt("sets"), it.optDouble("volumeKg", 0.0)) },
            records = o.getJSONArray("records").mapObjects { r ->
                val b = r.getJSONObject("best")
                RecordStat(
                    r.getString("exerciseId"), r.optString("name"), r.optString("muscleGroup"),
                    b.optDouble("weightKg", 0.0), b.optInt("reps"), b.optDouble("e1rmKg", 0.0), b.optString("date"),
                    optDouble(r, "changePct"), r.optJSONArray("trend")?.mapObjects { it.optDouble("e1rmKg", 0.0) }.orEmpty(),
                )
            },
            weight = w?.let { x ->
                WeightStat(
                    x.optJSONArray("logs")?.mapObjects { WeightLog(it.getString("date"), it.getDouble("weightKg")) }.orEmpty(),
                    optDouble(x, "latestKg"), optDouble(x, "changeKg"), optDouble(x, "rangeChangeKg"), optDouble(x, "minKg"), optDouble(x, "maxKg"),
                    bmi = x.optJSONObject("bmi")?.let { optDouble(it, "value") },
                )
            },
            achievements = o.optJSONObject("achievements")?.let { achievements(it) },
        )
    }

    fun planDay(d: JSONObject) = PlanDayDraft(
        d.getInt("dayOfWeek"), d.optString("title"), d.optString("focus", "general"),
        d.getJSONArray("exercises").mapObjects { PlanExercise(it.getString("exerciseId"), it.getInt("sets"), it.getInt("reps"), optDouble(it, "targetWeightKg"), it.optString("notes")) },
    )

    private fun optDouble(o: JSONObject, key: String): Double? = if (!o.has(key) || o.isNull(key)) null else o.optDouble(key)

    fun chatMessage(o: JSONObject): ChatHistoryMessage {
        val action = o.optJSONObject("meta")?.optJSONObject("action")
        return ChatHistoryMessage(o.optString("role") == "user", o.optString("content"), dayOverride(action), weeklyPlan(action), logWorkout(action), scheduleChange(action), agentActions(action))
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
            bmiValue = o.optJSONObject("bmi")?.let { optDouble(it, "value") },
            bmiCategory = o.optJSONObject("bmi")?.optString("category"),
            heightCm = optDouble(o, "heightCm"),
            bmiNote = o.optString("note"),
        )
    }

    fun achievements(a: JSONObject) = AchievementsInfo(
        unlocked = a.optInt("unlocked"), total = a.optInt("total"), points = a.optInt("points"), maxPoints = a.optInt("maxPoints"),
        rank = a.optString("rank"),
        nextRankName = a.optJSONObject("nextRank")?.optString("name"), nextRankPoints = a.optJSONObject("nextRank")?.optInt("points"),
        nextUp = a.optString("nextUp").takeIf { it.isNotBlank() && it != "null" },
        items = a.optJSONArray("items")?.mapObjects {
            Badge(it.getString("id"), it.optString("tier"), it.optString("icon"), it.optString("name"), it.optString("desc"), it.optDouble("value", 0.0), it.optDouble("target", 1.0), it.optBoolean("unlocked"))
        }.orEmpty(),
    )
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
data class BodySummary(
    val consent: Boolean, val logs: List<WeightLog>, val changeKg: Double?, val trendKgPerWeek: Double?, val bmi: String?, val careNote: String,
    val bmiValue: Double? = null, val bmiCategory: String? = null, val heightCm: Double? = null, val bmiNote: String = "",
)

data class ChatHistoryMessage(val fromMember: Boolean, val text: String, val dayOverride: DayOverrideOffer?, val weeklyPlan: WeeklyPlanOffer?, val logWorkout: LogWorkoutOffer? = null, val schedule: ScheduleChangeOffer? = null, val agent: List<AgentAction>? = null)

data class LoggedExerciseDraft(val exerciseId: String, val name: String, val sets: Int, val reps: Int, val weightKg: Double)
data class LogWorkoutOffer(val date: String, val dayName: String, val title: String, val minutes: Int?, val exercises: List<LoggedExerciseDraft>, val cardioMinutes: Int? = null, val replace: Boolean = false)

data class StatTotals(val sessions: Int, val sets: Int, val volumeKg: Double, val kcal: Int, val minutes: Int)
data class WeekStat(val weekStart: String, val totals: StatTotals)
data class DayStat(val date: String, val sets: Int, val minutes: Int, val active: Boolean, val restDay: Boolean)
data class MuscleStat(val group: String, val sets: Int, val volumeKg: Double)
data class RecordStat(
    val exerciseId: String, val name: String, val muscleGroup: String,
    val weightKg: Double, val reps: Int, val e1rmKg: Double, val date: String,
    val changePct: Double?, val trend: List<Double>,
)
data class WeightStat(val logs: List<WeightLog>, val latestKg: Double?, val changeKg: Double?, val rangeChangeKg: Double?, val minKg: Double?, val maxKg: Double?, val bmi: Double? = null)

/** One DTGym badge; value is capped at target by the server. */
data class Badge(val id: String, val tier: String, val icon: String, val name: String, val desc: String, val value: Double, val target: Double, val unlocked: Boolean)
data class AchievementsInfo(
    val unlocked: Int, val total: Int, val points: Int, val maxPoints: Int, val rank: String,
    val nextRankName: String?, val nextRankPoints: Int?, val nextUp: String?, val items: List<Badge>,
)
data class StatsOverview(
    val weeks: Int, val streak: Int, val bestStreak: Int, val activeDays: Int,
    val totals: StatTotals, val previous: StatTotals,
    val weekly: List<WeekStat>, val days: List<DayStat>, val muscles: List<MuscleStat>,
    val records: List<RecordStat>, val weight: WeightStat?,
    val achievements: AchievementsInfo? = null,
)
