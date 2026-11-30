package com.gym.app.ui.components

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.FileProvider
import com.caverock.androidsvg.SVG
import com.gym.app.data.ApiClient
import com.gym.app.data.PosterCache
import com.gym.app.data.PosterParse
import com.gym.app.data.PosterView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File

private sealed interface PosterState {
    data object Loading : PosterState
    data class Ready(val view: PosterView, val bitmap: Bitmap, val offline: Boolean) : PosterState
    data class Failed(val message: String) : PosterState
}

/** Draws the DTGym SVG poster to a bitmap at most [maxWidth] pixels wide. */
fun renderPosterSvg(svg: String, maxWidth: Int = 1080): Bitmap {
    val doc = SVG.getFromString(svg)
    val w = doc.documentWidth.takeIf { it > 0 } ?: 1080f
    val h = doc.documentHeight.takeIf { it > 0 } ?: 1920f
    val scale = minOf(1f, maxWidth / w)
    val bitmap = Bitmap.createBitmap((w * scale).toInt(), (h * scale).toInt(), Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.scale(scale, scale)
    doc.renderToCanvas(canvas)
    return bitmap
}

private suspend fun toReady(view: PosterView, imageBytes: ByteArray?, offline: Boolean): PosterState = withContext(Dispatchers.Default) {
    val uploaded = imageBytes?.let { BitmapFactory.decodeByteArray(it, 0, it.size) }
    PosterState.Ready(view, uploaded ?: renderPosterSvg(view.svg), offline)
}

private suspend fun loadPoster(api: ApiClient, cache: PosterCache, id: String, show: (PosterState) -> Unit) {
    val cached = withContext(Dispatchers.IO) { cache.read(id) }
    val cachedView = cached?.let { runCatching { PosterParse.view(it) }.getOrNull() }
    if (cachedView != null) show(toReady(cachedView, cachedView.imagePath?.let { withContext(Dispatchers.IO) { cache.readImage(id) } }, offline = false))
    try {
        val json: JSONObject = api.posterJson(id)
        val view = PosterParse.view(json)
        val bytes = view.imagePath?.let { api.bytes(it) }
        withContext(Dispatchers.IO) {
            cache.write(id, json)
            if (bytes != null) cache.writeImage(id, bytes)
        }
        show(toReady(view, bytes, offline = false))
    } catch (e: Exception) {
        if (cachedView != null) show(toReady(cachedView, cachedView.imagePath?.let { withContext(Dispatchers.IO) { cache.readImage(id) } }, offline = true))
        else show(PosterState.Failed(e.message ?: "Could not load the poster."))
    }
}

/** The "How to do it" poster on the exercise screen: tap for full screen and pinch to zoom, share as an image. */
@Composable
fun ExercisePoster(api: ApiClient, exerciseId: String) {
    val context = LocalContext.current
    val cache = remember { PosterCache(File(context.filesDir, "offline/posters")) }
    val state by produceState<PosterState>(PosterState.Loading, exerciseId) {
        loadPoster(api, cache, exerciseId) { value = it }
    }
    var fullscreen by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    when (val s = state) {
        PosterState.Loading -> Box(Modifier.fillMaxWidth().aspectRatio(0.56f).clip(RoundedCornerShape(16.dp)).background(Color(0xFF141416)), contentAlignment = Alignment.Center) {
            Text("Drawing the poster…", color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        is PosterState.Failed -> Text(s.message, color = MaterialTheme.colorScheme.onSurfaceVariant)
        is PosterState.Ready -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Image(
                bitmap = s.bitmap.asImageBitmap(),
                contentDescription = s.view.alt + " Tap to open full screen.",
                contentScale = ContentScale.FillWidth,
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).clickable { fullscreen = true },
            )
            if (s.offline) Text("Offline: showing the saved poster.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { fullscreen = true }) { Text("Full screen") }
                OutlinedButton(onClick = { scope.launch { sharePoster(context, s.bitmap, s.view.title) } }) { Text("Share / save") }
            }
            if (fullscreen) PosterViewer(s.bitmap, s.view.alt, onClose = { fullscreen = false })
        }
    }
}

@Composable
private fun PosterViewer(bitmap: Bitmap, alt: String, onClose: () -> Unit) {
    var scale by remember { mutableFloatStateOf(1f) }
    var offset by remember { mutableStateOf(Offset.Zero) }
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxSize().background(Color(0xFF0B0B0C))) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = onClose) { Text("Close", color = Color.White) }
            }
            Box(
                Modifier.fillMaxWidth().weight(1f).clipToBounds()
                    .pointerInput(Unit) {
                        detectTransformGestures { _, pan, zoom, _ ->
                            scale = (scale * zoom).coerceIn(1f, 5f)
                            offset = if (scale == 1f) Offset.Zero else offset + pan
                        }
                    }
                    .pointerInput(Unit) { detectTapGestures(onDoubleTap = { scale = if (scale > 1f) 1f else 2.5f; offset = Offset.Zero }) }
                    .semantics { contentDescription = "$alt Pinch to zoom, double tap to zoom in or out." },
            ) {
                Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState(), enabled = scale == 1f)) {
                    Image(
                        bitmap = bitmap.asImageBitmap(),
                        contentDescription = null,
                        contentScale = ContentScale.FillWidth,
                        modifier = Modifier.fillMaxWidth().graphicsLayer(scaleX = scale, scaleY = scale, translationX = offset.x, translationY = offset.y),
                    )
                }
            }
        }
    }
}

/** Safe file name for a shared poster. */
fun posterFileName(name: String): String =
    (name.trim().lowercase().replace(Regex("[^a-z0-9]+"), "-").trim('-').ifBlank { "exercise" }) + "-dtgym-poster.png"

private suspend fun sharePoster(context: Context, bitmap: Bitmap, name: String) {
    val file = withContext(Dispatchers.IO) {
        val dir = File(context.cacheDir, "shared-posters").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        File(dir, posterFileName(name)).also { f -> f.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) } }
    }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.posters", file)
    val send = Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        putExtra(Intent.EXTRA_STREAM, uri)
        putExtra(Intent.EXTRA_TITLE, "$name · DTGym")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    context.startActivity(Intent.createChooser(send, "Share the $name poster").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}
