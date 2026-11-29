package com.gym.app.playback

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.ListenableFuture
import com.gym.app.GymApplication
import com.gym.app.ui.MainActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.guava.future
import kotlinx.coroutines.launch

/**
 * Native background playback for gym-library audio. Media3 promotes this to a foreground service
 * with a media notification while playing, so music continues when the app is backgrounded, the
 * screen is off or the device is locked. Lock-screen, notification, headset and Bluetooth controls
 * all come from the MediaSession. Audio focus pauses for calls/other apps; unplugging headphones
 * pauses (becoming-noisy).
 */
class PlaybackService : MediaSessionService() {
    private var session: MediaSession? = null
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val app get() = application as GymApplication

    override fun onCreate() {
        super.onCreate()
        val player = ExoPlayer.Builder(this)
            .setAudioAttributes(
                AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(),
                /* handleAudioFocus = */ true,
            )
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build()
        player.addListener(persistListener(player))

        val openApp = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        session = MediaSession.Builder(this, player)
            .setSessionActivity(openApp)
            .setCallback(SessionCallback())
            .build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = session

    /** Keep playing when the task is swiped away; stop only if nothing is playing. */
    override fun onTaskRemoved(rootIntent: Intent?) {
        val player = session?.player
        if (player == null || !player.playWhenReady || player.mediaItemCount == 0) stopSelf()
    }

    override fun onDestroy() {
        session?.run {
            QueueStore.save(this@PlaybackService, snapshotOf(player))
            player.release()
            release()
        }
        session = null
        scope.cancel()
        super.onDestroy()
    }

    private fun persistListener(player: Player) = object : Player.Listener {
        override fun onEvents(player: Player, events: Player.Events) {
            if (events.containsAny(Player.EVENT_MEDIA_ITEM_TRANSITION, Player.EVENT_IS_PLAYING_CHANGED, Player.EVENT_TIMELINE_CHANGED)) {
                QueueStore.save(this@PlaybackService, snapshotOf(player))
            }
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            val id = mediaItem?.mediaId ?: return
            app.offline.markPlayed(id)
            scope.launch { app.api.recordPlay(id) }
        }
    }

    private inner class SessionCallback : MediaSession.Callback {
        /** Controllers send items whose URI travels in requestMetadata; restore it for the player. */
        override fun onAddMediaItems(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo,
            mediaItems: MutableList<MediaItem>,
        ): ListenableFuture<MutableList<MediaItem>> = Futures.immediateFuture(
            mediaItems.map { item ->
                val uri = item.requestMetadata.mediaUri ?: item.localConfiguration?.uri
                if (uri == null) item else item.buildUpon().setUri(uri).build()
            }.toMutableList(),
        )

        /** Playback resumption (e.g. from the system media controls after the app was killed). */
        override fun onPlaybackResumption(
            mediaSession: MediaSession,
            controller: MediaSession.ControllerInfo,
        ): ListenableFuture<MediaSession.MediaItemsWithStartPosition> = scope.future {
            val snapshot = QueueStore.load(this@PlaybackService) ?: throw UnsupportedOperationException("Nothing to resume")
            val items = snapshot.items.map { MediaItems.resolve(it, app.offline, app.api) }
            mediaSession.player.shuffleModeEnabled = snapshot.shuffle
            mediaSession.player.repeatMode = snapshot.repeatMode
            MediaSession.MediaItemsWithStartPosition(items, snapshot.index, snapshot.positionMs)
        }
    }

    companion object {
        fun snapshotOf(player: Player): QueueSnapshot = QueueSnapshot(
            items = (0 until player.mediaItemCount).map { MediaItems.toQueueItem(player.getMediaItemAt(it)) },
            index = player.currentMediaItemIndex.coerceAtLeast(0),
            positionMs = player.currentPosition.coerceAtLeast(0),
            shuffle = player.shuffleModeEnabled,
            repeatMode = player.repeatMode,
        )
    }
}

object QueueStore {
    private const val PREFS = "playback"
    private const val KEY = "queue"

    fun save(context: Context, snapshot: QueueSnapshot) {
        if (snapshot.items.isEmpty()) return
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, snapshot.encode()).apply()
    }

    fun load(context: Context): QueueSnapshot? =
        QueueSnapshot.decode(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null))
}
