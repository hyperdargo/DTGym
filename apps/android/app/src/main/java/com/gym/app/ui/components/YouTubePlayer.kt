package com.gym.app.ui.components

import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.view.View
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.gym.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

const val YOUTUBE_NOTICE =
    "Played with the official YouTube player. YouTube controls ads, availability and background playback; this app does not block, skip or alter them."

private class WebViewRef {
    var view: WebView? = null
}

/** YouTube refuses embeds that don't say which site they're on (error 153), so every load names the gym's site. */
private val EMBED_ORIGIN: String = BuildConfig.API_BASE_URL.trimEnd('/').let { u -> Regex("^(https?://[^/]+)").find(u)?.value ?: "https://localhost" }

private val ID = Regex("^[A-Za-z0-9_-]{6,64}$")

/** Pure: the official embed URL, opened directly (no wrapper page), or null for an invalid id. */
internal fun embedUrl(videoId: String?, playlistId: String?, origin: String = EMBED_ORIGIN): String? {
    val video = videoId?.takeIf { ID.matches(it) }
    val list = playlistId?.takeIf { ID.matches(it) }
    return when {
        video != null -> "https://www.youtube-nocookie.com/embed/$video?autoplay=1&playsinline=1&rel=0&origin=$origin"
        list != null -> "https://www.youtube-nocookie.com/embed/videoseries?list=$list&autoplay=1&playsinline=1&rel=0&origin=$origin"
        else -> null
    }
}

/** Pure: where "Open in YouTube" goes. */
internal fun watchUrl(videoId: String?, playlistId: String?): String? {
    val video = videoId?.takeIf { ID.matches(it) }
    val list = playlistId?.takeIf { ID.matches(it) }
    return when {
        video != null -> "https://www.youtube.com/watch?v=$video"
        list != null -> "https://www.youtube.com/playlist?list=$list"
        else -> null
    }
}

/** Pure: YouTube's public thumbnail for a video. */
internal fun thumbnailUrl(videoId: String?): String? = videoId?.takeIf { ID.matches(it) }?.let { "https://img.youtube.com/vi/$it/hqdefault.jpg" }

private val thumbs = OkHttpClient.Builder().callTimeout(10, TimeUnit.SECONDS).build()

private suspend fun loadThumb(url: String): ImageBitmap? = withContext(Dispatchers.IO) {
    runCatching {
        thumbs.newCall(Request.Builder().url(url).build()).execute().use { r ->
            if (!r.isSuccessful) null else r.body?.bytes()?.let { BitmapFactory.decodeByteArray(it, 0, it.size)?.asImageBitmap() }
        }
    }.getOrNull()
}

/**
 * Official YouTube embed. Shows the video's thumbnail first; tapping it loads the official player
 * straight into a WebView (with the site as referrer), and "Open in YouTube" hands off to the app.
 * Foreground only: it pauses when the app goes to the background, as YouTube's terms require.
 */
@Composable
fun YouTubePlayer(videoId: String? = null, playlistId: String? = null, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val embed = remember(videoId, playlistId) { embedUrl(videoId, playlistId) }
    val watch = remember(videoId, playlistId) { watchUrl(videoId, playlistId) }
    var playing by rememberSaveable(videoId, playlistId) { mutableStateOf(false) }
    var thumb by remember(videoId) { mutableStateOf<ImageBitmap?>(null) }
    LaunchedEffect(videoId) { thumbnailUrl(videoId)?.let { thumb = loadThumb(it) } }

    Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        val box = Modifier.fillMaxWidth().aspectRatio(16f / 9f)
        val frame = box.clip(RoundedCornerShape(12.dp)).background(Color.Black)
        if (playing && embed != null) {
            // No clip or layer on the player itself: the video picture is drawn on its own surface,
            // and clipping or an off-screen layer leaves sound with a black picture.
            EmbedView(embed, box)
        } else {
            Box(frame.clickable(enabled = embed != null) { playing = true }, contentAlignment = Alignment.Center) {
                thumb?.let { Image(it, contentDescription = null, modifier = Modifier.fillMaxSize(), contentScale = ContentScale.Crop) }
                Box(
                    Modifier.size(64.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Filled.PlayArrow, contentDescription = "Play video", tint = MaterialTheme.colorScheme.onPrimary, modifier = Modifier.size(36.dp))
                }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(YOUTUBE_NOTICE, style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
            if (watch != null) {
                TextButton(onClick = {
                    try {
                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(watch)))
                    } catch (_: ActivityNotFoundException) {
                        // No browser or YouTube app: nothing to hand off to.
                    }
                }) { Text("Open in YouTube") }
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@Composable
private fun EmbedView(url: String, modifier: Modifier) {
    val owner = LocalLifecycleOwner.current
    val ref = remember { WebViewRef() }
    DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_PAUSE -> ref.view?.onPause()
                Lifecycle.Event.ON_RESUME -> ref.view?.onResume()
                else -> Unit
            }
        }
        owner.lifecycle.addObserver(observer)
        onDispose {
            owner.lifecycle.removeObserver(observer)
            ref.view?.destroy()
            ref.view = null
        }
    }
    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            WebView(ctx).apply {
                // AndroidView defaults to WRAP_CONTENT, which makes WebView size the page to its content:
                // YouTube's 100%-height player then collapses to 0 px (sound and controls, no picture).
                layoutParams = android.view.ViewGroup.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.MATCH_PARENT)
                setBackgroundColor(android.graphics.Color.BLACK)
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.mediaPlaybackRequiresUserGesture = false // the tap on the thumbnail was the gesture
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                webChromeClient = FullscreenChrome(ctx)
                webViewClient = object : WebViewClient() {
                    // Stay on the player; anything else (YouTube logo, "watch on YouTube") opens outside.
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                        val u = request.url
                        if (u.host == "www.youtube-nocookie.com" && u.path.orEmpty().startsWith("/embed/")) return false
                        runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, u)) }
                        return true
                    }
                }
                loadUrl(url, mapOf("Referer" to "$EMBED_ORIGIN/"))
                ref.view = this
            }
        },
    )
}

/** Lets the player's fullscreen button work: the video view is shown over the whole activity. */
private class FullscreenChrome(private val context: android.content.Context) : WebChromeClient() {
    private var custom: View? = null
    private var callback: CustomViewCallback? = null

    private fun activity(): android.app.Activity? {
        var c = context
        while (c is android.content.ContextWrapper) {
            if (c is android.app.Activity) return c
            c = c.baseContext
        }
        return null
    }

    override fun onShowCustomView(view: View, cb: CustomViewCallback) {
        val decor = activity()?.window?.decorView as? android.widget.FrameLayout ?: return cb.onCustomViewHidden()
        custom?.let { decor.removeView(it) }
        view.setBackgroundColor(android.graphics.Color.BLACK)
        decor.addView(view, android.widget.FrameLayout.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.MATCH_PARENT))
        custom = view
        callback = cb
    }

    override fun onHideCustomView() {
        val decor = activity()?.window?.decorView as? android.widget.FrameLayout
        custom?.let { decor?.removeView(it) }
        custom = null
        callback?.onCustomViewHidden()
        callback = null
    }
}
