package com.gym.app.ui.components

import android.annotation.SuppressLint
import com.gym.app.BuildConfig
import android.webkit.WebChromeClient
import android.webkit.WebView
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver

const val YOUTUBE_NOTICE =
    "Played with the official YouTube player. YouTube controls ads, availability and background playback; this app does not block, skip or alter them."

private class WebViewRef {
    var view: WebView? = null
}

/**
 * YouTube refuses embeds that don't say which site they're on (player error 153, a blank player),
 * so the page is hosted under the gym's own origin and sends it as the referrer.
 */
private val EMBED_ORIGIN: String = BuildConfig.API_BASE_URL.trimEnd('/').let { u -> Regex("^(https?://[^/]+)").find(u)?.value ?: "https://localhost" }

private val ID = Regex("^[A-Za-z0-9_-]{6,64}$")

/** Builds a page that hosts only the official YouTube IFrame player, unmodified. */
internal fun embedHtml(videoId: String?, playlistId: String?, origin: String = EMBED_ORIGIN): String {
    val video = videoId?.takeIf { ID.matches(it) }
    val list = playlistId?.takeIf { ID.matches(it) }
    val src = when {
        video != null -> "https://www.youtube-nocookie.com/embed/$video?playsinline=1&rel=0&origin=$origin"
        list != null -> "https://www.youtube-nocookie.com/embed/videoseries?list=$list&playsinline=1&rel=0&origin=$origin"
        else -> "about:blank"
    }
    return """<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;height:100%;background:#000}iframe{border:0;width:100%;height:100%}</style></head>
<body><iframe src="$src" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></body></html>"""
}

/**
 * Official YouTube embed in a WebView. Foreground only: it pauses when the app goes to the
 * background, as YouTube's terms require. Background audio is only for gym-library tracks.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun YouTubePlayer(videoId: String? = null, playlistId: String? = null, modifier: Modifier = Modifier) {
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
    Column(modifier) {
        AndroidView(
            modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f),
            factory = { ctx ->
                WebView(ctx).apply {
                    settings.javaScriptEnabled = true
                    settings.mediaPlaybackRequiresUserGesture = true
                    settings.allowFileAccess = false
                    settings.allowContentAccess = false
                    webChromeClient = WebChromeClient()
                    loadDataWithBaseURL("$EMBED_ORIGIN/", embedHtml(videoId, playlistId), "text/html", "utf-8", null)
                    ref.view = this
                }
            },
        )
        Text(YOUTUBE_NOTICE, style = MaterialTheme.typography.bodySmall)
    }
}
