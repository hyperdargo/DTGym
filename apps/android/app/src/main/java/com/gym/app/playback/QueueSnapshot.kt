package com.gym.app.playback

import org.json.JSONArray
import org.json.JSONObject

data class QueueItem(val trackId: String, val title: String, val artist: String)

/** What is persisted so playback can resume after the app or service is killed. */
data class QueueSnapshot(
    val items: List<QueueItem>,
    val index: Int,
    val positionMs: Long,
    val shuffle: Boolean,
    val repeatMode: Int,
) {
    fun encode(): String = JSONObject()
        .put("items", JSONArray(items.map { JSONObject().put("trackId", it.trackId).put("title", it.title).put("artist", it.artist) }))
        .put("index", index)
        .put("positionMs", positionMs)
        .put("shuffle", shuffle)
        .put("repeatMode", repeatMode)
        .toString()

    companion object {
        fun decode(text: String?): QueueSnapshot? = runCatching {
            val o = JSONObject(text ?: return null)
            val arr = o.getJSONArray("items")
            val items = (0 until arr.length()).map {
                val i = arr.getJSONObject(it)
                QueueItem(i.getString("trackId"), i.optString("title"), i.optString("artist"))
            }
            if (items.isEmpty()) return null
            QueueSnapshot(
                items = items,
                index = o.optInt("index").coerceIn(0, items.lastIndex),
                positionMs = o.optLong("positionMs").coerceAtLeast(0),
                shuffle = o.optBoolean("shuffle"),
                repeatMode = o.optInt("repeatMode"),
            )
        }.getOrNull()
    }
}
