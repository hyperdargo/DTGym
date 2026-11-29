package com.gym.app.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/**
 * Checks this gym's server for a newer build on every launch and downloads it in the background.
 * Android never lets a sideloaded app install itself silently, so the last step is one tap on the
 * system installer. Android also refuses any APK not signed with this app's key, and we check the
 * SHA-256 from version.json before offering it.
 */
class AppUpdater(private val context: Context, private val baseUrl: String, private val installedVersionCode: Int) {
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(120, TimeUnit.SECONDS)
        .build()
    private val dir get() = File(context.cacheDir, "updates").apply { mkdirs() }

    /** A newer manifest, or null when up to date or the server can't be reached. */
    suspend fun check(): UpdateManifest? = withContext(Dispatchers.IO) {
        runCatching {
            http.newCall(Request.Builder().url("$baseUrl/downloads/version.json").header("Cache-Control", "no-cache").build()).execute().use { res ->
                if (!res.isSuccessful) return@use null
                UpdateManifest.parse(res.body?.string().orEmpty())?.takeIf { it.isNewerThan(installedVersionCode) }
            }
        }.getOrNull()
    }

    /** Downloads (or reuses) the APK and returns it only if its SHA-256 matches. */
    suspend fun download(m: UpdateManifest): File = withContext(Dispatchers.IO) {
        dir.listFiles()?.filter { it.name != "${m.versionCode}.apk" }?.forEach { it.delete() }
        val target = File(dir, "${m.versionCode}.apk")
        if (target.exists() && sha256(target) == m.sha256) return@withContext target
        val part = File(dir, "${m.versionCode}.part")
        http.newCall(Request.Builder().url("$baseUrl/downloads/${m.file}").build()).execute().use { res ->
            if (!res.isSuccessful) throw IOException("Update download failed (${res.code})")
            val body = res.body ?: throw IOException("Update download was empty")
            part.outputStream().use { out -> body.byteStream().copyTo(out) }
        }
        if (sha256(part) != m.sha256) {
            part.delete()
            throw IOException("Downloaded update failed its integrity check")
        }
        if (!part.renameTo(target)) throw IOException("Could not save the update")
        target
    }

    /** True when Android lets this app open the installer (the user grants it once). */
    fun canInstall(): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()

    fun openInstallPermissionSettings() {
        context.startActivity(
            Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${context.packageName}"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }

    fun install(apk: File) {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.updates", apk)
        context.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }

    private fun sha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(64 * 1024)
            while (true) {
                val n = input.read(buf)
                if (n < 0) break
                digest.update(buf, 0, n)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}
