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
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit

class ApiException(val status: Int, message: String) : IOException(message)

/**
 * Talks only to this gym's backend. All AI and YouTube Data API calls happen server-side, so this
 * client has no provider URL, model name or API key.
 */
class ApiClient(private val baseUrl: String, private val session: SessionStore) {
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .build()
    private val jsonType = "application/json".toMediaType()

    val signedIn: Boolean get() = session.token != null

    fun signOut() = session.clear()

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

    suspend fun tracks(): List<Track> = (get("/api/music/tracks") as JSONArray).mapObjects(Parse::track)

    suspend fun playlists(): List<PlaylistSummary> = (get("/api/music/playlists") as JSONArray).mapObjects {
        PlaylistSummary(it.getString("id"), it.getString("name"), it.optStringOrNull("category"), it.optStringOrNull("workoutFocus"))
    }

    suspend fun playlistPlayback(id: String): List<PlaybackEntry> {
        val data = get("/api/music/playlists/$id/playback") as JSONObject
        val tracks = data.getJSONArray("tracks").mapObjects(Parse::track)
        var nativeIndex = 0
        return data.getJSONArray("queue").mapObjects { q ->
            if (q.getString("kind") == "native-stream") {
                PlaybackEntry.Native(tracks[nativeIndex++], absolute(q.getString("url")))
            } else {
                PlaybackEntry.YouTube(q.getString("youtubePlaylistId"), q.optString("notice"))
            }
        }
    }

    /** Short-lived signed URL. purpose=download also records the member's download grant. */
    suspend fun streamUrl(trackId: String, purpose: String = "stream"): String =
        absolute((get("/api/music/tracks/$trackId/stream-url?purpose=$purpose") as JSONObject).getString("url"))

    suspend fun releaseDownload(trackId: String) {
        delete("/api/music/downloads/$trackId")
    }

    suspend fun cleanupDays(): Int = (get("/api/music/prefs") as JSONObject).optInt("offlineAutoCleanupDays", 0)

    suspend fun setCleanupDays(days: Int) {
        val body = JSONObject().put("offlineAutoCleanupDays", days.coerceIn(0, 365))
        call(request("/api/music/prefs").patch(body.toString().toRequestBody(jsonType)))
    }

    suspend fun recordPlay(trackId: String) {
        runCatching { post("/api/music/plays/$trackId") }
    }

    suspend fun today(): TodayWorkout = Parse.today(get("/api/workouts/today") as JSONObject)

    suspend fun exercises(): List<Exercise> = (get("/api/exercises") as JSONArray).mapObjects(Parse::exercise)

    suspend fun exerciseVideos(id: String): List<Video> = (get("/api/exercises/$id/videos") as JSONArray).mapObjects(Parse::video)

    /** The playlist to offer when a workout with this focus starts, or null when none / offers are off. */
    suspend fun workoutOffer(focus: String): PlaylistSummary? {
        val data = get("/api/music/workout-offer?focus=" + java.net.URLEncoder.encode(focus, "UTF-8")) as JSONObject
        if (!data.optBoolean("offer")) return null
        val p = data.getJSONObject("playlist")
        return PlaylistSummary(p.getString("id"), p.getString("name"), p.optStringOrNull("category"), p.optStringOrNull("workoutFocus"))
    }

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
    suspend fun dismissDayOverride(id: String) { post("/api/coach/day-overrides/$id/dismiss") }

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

    /** Downloads to [target], reporting progress 0..1. Writes a temp file first so partial files never play. */
    suspend fun download(url: String, target: File, onProgress: (Float) -> Unit) = withContext(Dispatchers.IO) {
        val tmp = File(target.parentFile, target.name + ".part")
        http.newCall(Request.Builder().url(url).build()).execute().use { res ->
            val body = res.body
            if (!res.isSuccessful || body == null) throw ApiException(res.code, "Download failed (${res.code})")
            val total = body.contentLength().coerceAtLeast(1)
            body.byteStream().use { input ->
                tmp.outputStream().use { out ->
                    val buffer = ByteArray(64 * 1024)
                    var read = 0L
                    while (true) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        out.write(buffer, 0, n)
                        read += n
                        onProgress((read.toFloat() / total).coerceAtMost(1f))
                    }
                }
            }
        }
        if (!tmp.renameTo(target)) {
            tmp.delete()
            throw IOException("Could not save download")
        }
    }
}
