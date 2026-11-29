package com.gym.app.ui

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.gym.app.BuildConfig
import com.gym.app.update.AppUpdater
import com.gym.app.update.UpdateManifest

/**
 * On launch: look for a newer build and offer it once. "Download" opens the APK in the browser;
 * the member opens the downloaded file to install. "Later" hides it until the next launch.
 */
@Composable
fun UpdatePrompt(baseUrl: String) {
    val context = LocalContext.current
    val updater = remember { AppUpdater(context.applicationContext, baseUrl.trimEnd('/'), BuildConfig.VERSION_CODE) }
    var available by remember { mutableStateOf<UpdateManifest?>(null) }
    var dismissed by remember { mutableStateOf(false) }
    var noBrowser by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) { available = updater.check() }

    val manifest = available ?: return
    if (dismissed) return
    AlertDialog(
        onDismissRequest = { dismissed = true },
        title = { Text("Update available: ${manifest.versionName}") },
        text = {
            Text(
                buildString {
                    if (manifest.notes.isNotBlank()) append(manifest.notes).append("\n\n")
                    append("Tap Download, then open the downloaded file to install it. Your data stays.")
                    if (noBrowser) append("\n\nNo browser found. Open this link to download:\n").append(updater.downloadUrl(manifest))
                },
            )
        },
        confirmButton = {
            TextButton(onClick = { if (updater.openDownload(manifest)) dismissed = true else noBrowser = true }) { Text("Download") }
        },
        dismissButton = { TextButton(onClick = { dismissed = true }) { Text("Later") } },
    )
}
