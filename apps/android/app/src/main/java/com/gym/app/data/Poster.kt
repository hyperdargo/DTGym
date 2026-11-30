package com.gym.app.data

import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** An exercise's DTGym how-to poster: the drawn SVG, or the gym's own uploaded image. */
data class PosterView(
    val exerciseId: String,
    val svg: String,
    val alt: String,
    val title: String,
    val setup: List<String>,
    val steps: List<String>,
    val breathing: String,
    val mistakes: List<String>,
    val safety: String,
    /** Path of the gym's uploaded image (needs the bearer token), or null for the DTGym poster. */
    val imagePath: String?,
    val imageVersion: String?,
) {
    /** Readable text version for TalkBack and for when the image cannot be shown. */
    val asText: String
        get() = buildString {
            append("Set up: ").append(setup.joinToString(" ")).append('\n')
            steps.forEachIndexed { i, s -> append(i + 1).append(". ").append(s).append('\n') }
            append("Breathing: ").append(breathing).append('\n')
            append("Common mistakes: ").append(mistakes.joinToString(" ")).append('\n')
            append("Safety: ").append(safety)
        }
}

object PosterParse {
    private fun JSONArray?.strings(): List<String> = if (this == null) emptyList() else List(length()) { optString(it) }.filter { it.isNotBlank() }

    fun view(o: JSONObject): PosterView {
        val c = o.optJSONObject("content") ?: JSONObject()
        val image = o.optJSONObject("image")
        return PosterView(
            exerciseId = o.getString("exerciseId"),
            svg = o.optString("svg"),
            alt = o.optString("alt"),
            title = c.optString("title"),
            setup = c.optJSONArray("setup").strings(),
            steps = c.optJSONArray("steps").strings(),
            breathing = c.optString("breathing"),
            mistakes = c.optJSONArray("mistakes").strings(),
            safety = c.optString("safety"),
            imagePath = image?.optString("url")?.takeIf { it.startsWith("/api/") },
            imageVersion = image?.optString("updatedAt"),
        )
    }
}

/**
 * Keeps the last poster seen for each exercise on the phone, so the how-to still shows in a gym with
 * no signal. Files are named from a hash of the id, never the raw id.
 */
class PosterCache(private val dir: File) {
    private fun name(exerciseId: String) = "p" + exerciseId.hashCode().toUInt().toString(16) + exerciseId.length

    private fun jsonFile(id: String) = File(dir, name(id) + ".json")
    fun imageFile(id: String) = File(dir, name(id) + ".img")

    fun read(exerciseId: String): JSONObject? = runCatching {
        val f = jsonFile(exerciseId)
        if (!f.isFile) null else JSONObject(f.readText()).takeIf { it.optString("exerciseId") == exerciseId }
    }.getOrNull()

    fun write(exerciseId: String, json: JSONObject) {
        runCatching {
            dir.mkdirs()
            val tmp = File(dir, name(exerciseId) + ".tmp")
            tmp.writeText(json.toString())
            tmp.renameTo(jsonFile(exerciseId)) || run { jsonFile(exerciseId).writeText(json.toString()); tmp.delete() }
        }
    }

    fun writeImage(exerciseId: String, bytes: ByteArray) {
        runCatching { dir.mkdirs(); imageFile(exerciseId).writeBytes(bytes) }
    }

    fun readImage(exerciseId: String): ByteArray? = runCatching { imageFile(exerciseId).takeIf { it.isFile }?.readBytes() }.getOrNull()
}
