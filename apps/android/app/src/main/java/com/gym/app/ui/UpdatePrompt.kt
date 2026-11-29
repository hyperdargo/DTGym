package com.gym.app.ui

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import com.gym.app.BuildConfig
import com.gym.app.update.AppUpdater
import com.gym.app.update.UpdateManifest
import kotlinx.coroutines.launch
import java.io.File

/**
 * On every launch: look for a newer build, download and verify it quietly, then ask once to install.
 * "Later" hides it until the next launch.
 */
@Composable
fun UpdatePrompt(baseUrl: String) {
    val context = LocalContext.current
    val updater = remember { AppUpdater(context.applicationContext, baseUrl.trimEnd('/'), BuildConfig.VERSION_CODE) }
    val scope = rememberCoroutineScope()
    var ready by remember { mutableStateOf<Pair<UpdateManifest, File>?>(null) }
    var dismissed by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        val manifest = updater.check() ?: return@LaunchedEffect
        runCatching { updater.download(manifest) }
            .onSuccess { ready = manifest to it }
            .onFailure { error = it.message }
    }

    val update = ready ?: return
    if (dismissed) return
    val (manifest, apk) = update
    AlertDialog(
        onDismissRequest = { dismissed = true },
        title = { Text("Update ready: ${manifest.versionName}") },
        text = {
            Text(
                buildString {
                    if (manifest.notes.isNotBlank()) append(manifest.notes).append("\n\n")
                    append(if (updater.canInstall()) "Tap Install and confirm on the next screen. Your data stays."
                    else "Allow DTGym to install updates once (next screen), then come back and tap Install.")
                    error?.let { append("\n\n").append(it) }
                },
            )
        },
        confirmButton = {
            TextButton(onClick = {
                scope.launch {
                    if (updater.canInstall()) updater.install(apk) else updater.openInstallPermissionSettings()
                }
            }) { Text(if (updater.canInstall()) "Install" else "Allow installs") }
        },
        dismissButton = { TextButton(onClick = { dismissed = true }) { Text("Later") } },
    )
}
