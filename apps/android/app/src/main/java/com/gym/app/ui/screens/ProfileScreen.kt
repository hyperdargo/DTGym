package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.gym.app.BuildConfig
import com.gym.app.GymApplication
import com.gym.app.data.Me
import com.gym.app.ui.components.Section

@Composable
fun ProfileScreen(app: GymApplication, me: Me?, onMeChanged: (Me) -> Unit, onSignOut: () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Profile", style = MaterialTheme.typography.headlineSmall)
        if (me != null) AccountSection(app.api, me, onMeChanged)
        Section("Synced with the website") {
            Text("Your routine, workouts, weight log and coach chats are saved to your gym account, so the app and ${app.api.serverBaseUrl.removePrefix("https://")} always show the same data.")
        }
        Section("AI coach & privacy") {
            Text("Your gym manages the AI coach settings. You can choose what the coach may use and keep or delete your chat history on the website under Profile.")
        }
        Text("Version ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Button(onClick = onSignOut) { Text("Sign out") }
    }
}
