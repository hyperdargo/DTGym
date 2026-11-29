package com.gym.app.playback

import android.net.Uri
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import com.gym.app.data.ApiClient
import com.gym.app.data.Track

/** Builds media items for gym-library audio. The mediaId is always the track id. */
object MediaItems {
    fun forTrack(track: Track, uri: String): MediaItem = build(QueueItem(track.id, track.title, track.artist), uri)

    fun build(item: QueueItem, uri: String): MediaItem = MediaItem.Builder()
        .setMediaId(item.trackId)
        .setUri(uri)
        .setRequestMetadata(MediaItem.RequestMetadata.Builder().setMediaUri(Uri.parse(uri)).build())
        .setMediaMetadata(
            MediaMetadata.Builder()
                .setTitle(item.title)
                .setArtist(item.artist)
                .setIsPlayable(true)
                .setIsBrowsable(false)
                .build(),
        )
        .build()

    fun toQueueItem(item: MediaItem) = QueueItem(item.mediaId, item.mediaMetadata.title?.toString().orEmpty(), item.mediaMetadata.artist?.toString().orEmpty())

    /** Prefers the downloaded file; otherwise fetches a fresh signed stream URL (old ones expire). */
    suspend fun resolve(item: QueueItem, offline: OfflineStore, api: ApiClient): MediaItem {
        val file = offline.fileFor(item.trackId)
        val uri = file?.let { Uri.fromFile(it).toString() } ?: api.streamUrl(item.trackId)
        return build(item, uri)
    }
}
