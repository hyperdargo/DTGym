package com.gym.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

class ApiException(val status: Int, message: String) : IOException(message)

/**
 * Talks only to this gym's backend. All AI and YouTube Data API calls happen server-side, so this
 * client has no provider URL, model name or API key.
 */
class ApiClient(private val baseUrl: String, private val session: SessionStore, private val cacheDir: java.io.File? = null) {
    /** Last exercise list, so the library and posters open in a gym with no signal. */
    private val exerciseCache = OfflineCache(cacheDir?.let { java.io.File(it, "exercises.json") })

    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .build()
    private val jsonType = "application/json".toMediaType()

    val signedIn: Boolean get() = session.token != null

    /** Also forgets saved offline copies: the next account may belong to another gym. */
    fun signOut() {
        session.clear()
        runCatching { cacheDir?.deleteRecursively() }
    }

    fun absolute(path: String): String = if (path.startsWith("http")) path else baseUrl.trimEnd('/') + path

    private fun request(path: String): Request.Builder {
        val builder = Request.Builder().url(absolute(path))
        session.token?.let { builder.header("Authorization", "Bearer $it") }
        return builder
    }

    private suspend fun call(builder: Request.Builder): Any? = withContext(Dispatchers.IO) {
        http.newCall(builder.build()).execute().use { res ->
            val body = runCatching { JSONObject(res.body?.string().orEmpty()) }.getOrNull()
            if (!res.isSuccessful || body?.optBoolean("success") != true) {
                val message = body?.optString("error")?.takeIf { it.isNotBlank() } ?: "Request failed (${res.code})"
                throw ApiException(res.code, message)
            }
            body.opt("data")
        }
    }

    suspend fun get(path: String): Any? = call(request(path).get())
    suspend fun post(path: String, body: JSONObject = JSONObject()): Any? = call(request(path).post(body.toString().toRequestBody(jsonType)))
    suspend fun delete(path: String): Any? = call(request(path).delete())
    suspend fun patch(path: String, body: JSONObject): Any? = call(request(path).patch(body.toString().toRequestBody(jsonType)))

    /** The signed-in session token, only for handing to this gym's own admin page in a WebView. */
    val sessionToken: String? get() = session.token
    val serverBaseUrl: String get() = baseUrl.trimEnd('/')

    suspend fun me(): Me = Parse.me(get("/api/me") as JSONObject)
    suspend fun updateName(name: String): Me = Parse.me(patch("/api/me", JSONObject().put("name", name)) as JSONObject)
    suspend fun changeEmail(email: String, currentPassword: String) {
        post("/api/me/email", JSONObject().put("email", email).put("currentPassword", currentPassword))
    }
    suspend fun changePassword(currentPassword: String, newPassword: String) {
        post("/api/me/password", JSONObject().put("currentPassword", currentPassword).put("newPassword", newPassword))
    }

    suspend fun login(email: String, password: String) {
        val data = post("/api/auth/login", JSONObject().put("email", email).put("password", password)) as JSONObject
        session.save(data.getString("token"))
    }

    /** Creates a member account on the gym server (no password recovery) and signs in. */
    suspend fun register(name: String, email: String, password: String) {
        val body = JSONObject().put("name", name).put("email", email).put("password", password).put("acknowledgeNoRecovery", true)
        val data = post("/api/auth/register", body) as JSONObject
        session.save(data.getString("token"))
    }

    suspend fun today(): TodayWorkout = Parse.today(get("/api/workouts/today") as JSONObject)

    suspend fun exercises(): List<Exercise> =
        exerciseCache.fetch({ (get("/api/exercises") as JSONArray).toString() }) { JSONArray(it).mapObjects(Parse::exercise) }

    /** Raw poster JSON (kept as JSON so it can be cached for offline use). */
    suspend fun posterJson(id: String): JSONObject = get("/api/exercises/$id/poster") as JSONObject

    /** Bytes of a file served by this gym's backend, sent with the session token (e.g. an uploaded poster). */
    suspend fun bytes(path: String): ByteArray = withContext(Dispatchers.IO) {
        http.newCall(request(path).get().build()).execute().use { res ->
            if (!res.isSuccessful) throw ApiException(res.code, "Request failed (${res.code})")
            res.body?.bytes() ?: ByteArray(0)
        }
    }

    /** The endpoint returns { exercise, defaultVideoId, videos: [...] }. */
    suspend fun exerciseVideos(id: String): List<Video> = Parse.exerciseVideos(get("/api/exercises/$id/videos") as JSONObject)

    // ---- Training ----------------------------------------------------------------------------
    suspend fun week(): WeekView = Parse.week(get("/api/workouts/week") as JSONObject)
    suspend fun suggestions(): Suggestions = Parse.suggestions(get("/api/workouts/suggestions") as JSONObject)
    suspend fun startWorkout(): WorkoutSession = Parse.session((post("/api/workouts/start") as JSONObject).getJSONObject("session"))
    suspend fun logSet(sessionId: String, exerciseId: String, weightKg: Double, reps: Int): WorkoutSession =
        Parse.session(post("/api/workouts/$sessionId/sets", JSONObject().put("exerciseId", exerciseId).put("weightKg", weightKg).put("reps", reps)) as JSONObject)
    suspend fun finishWorkout(sessionId: String, pain: Boolean): WorkoutSummary =
        Parse.summary((post("/api/workouts/$sessionId/complete", JSONObject().put("painReported", pain)) as JSONObject).getJSONObject("summary"))
    suspend fun weekProgress(): WeekProgress = Parse.weekProgress(get("/api/coach/progress?period=week&ai=0") as JSONObject)

    /** Saves a routine as the member's own plan; returns the new week. */
    suspend fun savePlan(name: String, schedule: List<PlanDayDraft>): WeekView {
        val days = JSONArray()
        schedule.forEach { d ->
            val ex = JSONArray()
            d.exercises.forEach { e ->
                ex.put(JSONObject().put("exerciseId", e.exerciseId).put("sets", e.sets).put("reps", e.reps).put("targetWeightKg", e.targetWeightKg ?: JSONObject.NULL).put("notes", ""))
            }
            days.put(JSONObject().put("dayOfWeek", d.dayOfWeek).put("title", d.title).put("focus", d.focus).put("exercises", ex))
        }
        return Parse.week(post("/api/me/plan", JSONObject().put("name", name).put("schedule", days)) as JSONObject)
    }

    suspend fun routineSetup(a: RoutineAnswers): RoutineProposal {
        val body = JSONObject().put("gymDays", JSONArray(a.gymDays)).put("trainingMonths", a.trainingMonths).put("goal", a.goal).put("saveBodyStats", a.saveBodyStats)
        a.heightCm?.let { body.put("heightCm", it) }
        a.weightKg?.let { body.put("weightKg", it) }
        a.birthYear?.let { body.put("birthYear", it) }
        a.sex?.let { body.put("sex", it) }
        return Parse.proposal(post("/api/me/routine/setup", body) as JSONObject)
    }

    // ---- Stats ---------------------------------------------------------------------------------
    suspend fun stats(weeks: Int): StatsOverview = Parse.stats(get("/api/stats?weeks=$weeks") as JSONObject)

    /** Saves the finished workout the coach proposed; returns the calories and a note about tomorrow. */
    suspend fun logCompleted(o: LogWorkoutOffer): Pair<Int?, String?> {
        val ex = JSONArray()
        o.exercises.forEach { e -> ex.put(JSONObject().put("exerciseId", e.exerciseId).put("sets", e.sets).put("reps", e.reps).put("weightKg", e.weightKg)) }
        val body = JSONObject().put("date", o.date).put("minutes", o.minutes ?: JSONObject.NULL).put("cardioMinutes", o.cardioMinutes ?: JSONObject.NULL).put("replace", o.replace).put("title", o.title.take(80)).put("exercises", ex)
        val r = post("/api/workouts/log-completed", body) as? JSONObject
        return (r?.let { if (it.isNull("kcal")) null else it.optInt("kcal") }) to r?.optStringOrNull("tomorrow")
    }

    // ---- Body weight -------------------------------------------------------------------------
    suspend fun body(): BodySummary = Parse.body(get("/api/body") as JSONObject)
    suspend fun setBodyTracking(on: Boolean): BodySummary = Parse.body(call(request("/api/body/consent").put(JSONObject().put("on", on).toString().toRequestBody(jsonType))) as JSONObject)
    suspend fun setHeight(cm: Double): BodySummary = Parse.body(patch("/api/body/profile", JSONObject().put("heightCm", cm)) as JSONObject)
    suspend fun logDailyWeight(kg: Double): BodySummary = Parse.body(post("/api/body", JSONObject().put("weightKg", kg).put("tune", false)) as JSONObject)

    // ---- Food log (opt-in) ---------------------------------------------------------------------
    suspend fun foodDay(date: String? = null): FoodDay = FoodParse.day(get(if (date == null) "/api/food" else "/api/food?date=$date") as JSONObject)
    suspend fun addFood(name: String, kcal: Int, meal: String, date: String): FoodDay =
        FoodParse.day(post("/api/food", JSONObject().put("name", name.trim()).put("kcal", kcal).put("meal", meal).put("date", date)) as JSONObject)
    suspend fun removeFood(id: String): FoodDay = FoodParse.day(delete("/api/food/$id") as JSONObject)
    suspend fun setFoodLogging(on: Boolean): FoodDay = FoodParse.day(call(request("/api/food/consent").put(JSONObject().put("on", on).toString().toRequestBody(jsonType))) as JSONObject)

    // ---- Coach history -----------------------------------------------------------------------
    suspend fun latestThreadId(): String? = (get("/api/coach/threads") as JSONArray).let { if (it.length() == 0) null else it.getJSONObject(0).getString("id") }
    suspend fun threadMessages(id: String): List<ChatHistoryMessage> = (get("/api/coach/threads/$id") as JSONArray).mapObjects(Parse::chatMessage)

    suspend fun waterToday(): WaterToday = Parse.water(get("/api/water/today") as JSONObject)
    suspend fun addWater(ml: Int): WaterToday = Parse.water(post("/api/water", JSONObject().put("ml", ml)) as JSONObject)
    suspend fun visits(): VisitSummary = Parse.visits(get("/api/visits/summary") as JSONObject)
    suspend fun checkIn(): VisitSummary = Parse.visits(post("/api/visits/check-in") as JSONObject)
    suspend fun checkOut(): VisitSummary = Parse.visits(post("/api/visits/check-out") as JSONObject)
    suspend fun bodyCheckIn(): BodyCheckIn = Parse.bodyCheckIn(get("/api/body") as JSONObject)
    suspend fun logWeight(kg: Double): Pair<BodyCheckIn, BodyAdjustmentOffer?> {
        val o = post("/api/body", JSONObject().put("weightKg", kg)) as JSONObject
        return Parse.bodyCheckIn(o) to Parse.bodyAdjustment(o.optJSONObject("adjustment"))
    }
    suspend fun snoozeCheckIn(): BodyCheckIn = Parse.bodyCheckIn(post("/api/body/check-in/snooze") as JSONObject)
    suspend fun applyDayOverride(id: String) { post("/api/coach/day-overrides/$id/apply") }
    /** Applies ("apply") or undoes ("dismiss") a multi-day schedule change as one. */
    suspend fun scheduleChange(ids: List<String>, op: String) { post("/api/coach/day-overrides/batch", JSONObject().put("ids", JSONArray(ids)).put("op", op)) }
    suspend fun dismissDayOverride(id: String) { post("/api/coach/day-overrides/$id/dismiss") }
    /** Apply, reject ("No thanks") or undo one coach change; returns its new state. */
    suspend fun agentAction(id: String, op: String): AgentAction = Parse.agentAction(post("/api/coach/actions/$id/$op") as JSONObject)

    suspend fun latestMotivation(): String? = (get("/api/coach/motivation/latest") as? JSONObject)?.optStringOrNull("text")

    /** Streams the coach reply via SSE. Errors before the stream starts arrive as ApiException. */
    fun coachStream(message: String, threadId: String?): Flow<CoachEvent> = flow {
        val body = JSONObject().put("message", message)
        if (threadId != null) body.put("threadId", threadId)
        val req = request("/api/coach/chat/stream").post(body.toString().toRequestBody(jsonType)).build()
        http.newCall(req).execute().use { res ->
            if (!res.isSuccessful || !res.header("content-type").orEmpty().startsWith("text/event-stream")) {
                val err = runCatching { JSONObject(res.body?.string().orEmpty()).optString("error") }.getOrNull()
                throw ApiException(res.code, err?.takeIf { it.isNotBlank() } ?: "The AI coach is unavailable.")
            }
            val source = res.body?.source() ?: return@use
            var parser = SseParser()
            while (true) {
                val line = source.readUtf8Line() ?: break
                val step = parser.feedLine(line)
                parser = step.next
                step.events.forEach { emit(Parse.coachEvent(it)) }
            }
        }
    }.flowOn(Dispatchers.IO)
}
