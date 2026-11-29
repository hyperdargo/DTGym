package com.gym.app.update

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.concurrent.TimeUnit

/**
 * Checks this gym's server for a newer build on launch. The app never installs anything itself
 * (no install permission, which Play Protect treats as a warning sign): the download opens in the
 * browser and Android's own installer takes it from there. Android still refuses any APK not
 * signed with this app's key.
 */
class AppUpdater(private val context: Context, private val baseUrl: String, private val installedVersionCode: Int) {
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .build()

    /** A newer manifest, or null when up to date or the server can't be reached. */
    suspend fun check(): UpdateManifest? = withContext(Dispatchers.IO) {
        runCatching {
            http.newCall(Request.Builder().url("$baseUrl/downloads/version.json").header("Cache-Control", "no-cache").build()).execute().use { res ->
                if (!res.isSuccessful) return@use null
                UpdateManifest.parse(res.body?.string().orEmpty())?.takeIf { it.isNewerThan(installedVersionCode) }
            }
        }.getOrNull()
    }

    fun downloadUrl(m: UpdateManifest): String = downloadUrl(baseUrl, m)

    /** Opens the APK link in the browser. False when there is no app to open it. */
    fun openDownload(m: UpdateManifest): Boolean = try {
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(downloadUrl(m))).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    } catch (_: ActivityNotFoundException) {
        false
    }

    companion object {
        /** Pure: where the new build is served. The file name is already validated by [UpdateManifest.parse]. */
        fun downloadUrl(baseUrl: String, m: UpdateManifest): String = "${baseUrl.trimEnd('/')}/downloads/${m.file}"
    }
}
