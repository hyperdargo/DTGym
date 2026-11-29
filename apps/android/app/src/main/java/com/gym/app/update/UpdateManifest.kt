package com.gym.app.update

import org.json.JSONObject

/**
 * Published next to the APK as /downloads/version.json:
 * {"versionCode": 5, "versionName": "1.2.0", "file": "DTGym.apk", "sha256": "<hex>", "notes": "..."}
 */
data class UpdateManifest(
    val versionCode: Int,
    val versionName: String,
    val file: String,
    val sha256: String,
    val notes: String,
) {
    companion object {
        private val SAFE_FILE = Regex("^[A-Za-z0-9._-]+\\.apk$")
        private val SHA256 = Regex("^[0-9a-f]{64}$")

        /** Null when the manifest is malformed, so a bad file never triggers a download. */
        fun parse(json: String): UpdateManifest? = runCatching {
            val o = JSONObject(json)
            val m = UpdateManifest(
                versionCode = o.getInt("versionCode"),
                versionName = o.optString("versionName"),
                file = o.optString("file", "DTGym.apk"),
                sha256 = o.getString("sha256").lowercase(),
                notes = o.optString("notes"),
            )
            m.takeIf { it.versionCode > 0 && SAFE_FILE.matches(it.file) && SHA256.matches(it.sha256) }
        }.getOrNull()
    }

    fun isNewerThan(installedVersionCode: Int): Boolean = versionCode > installedVersionCode
}
