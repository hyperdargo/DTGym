package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.data.VisitSummary
import com.gym.app.data.WaterToday
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.Section
import com.gym.app.ui.components.rememberLoad
import com.gym.app.wellness.WaterPrefs
import com.gym.app.wellness.WaterReminder
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

internal fun formatClock(totalSec: Long): String {
    val s = totalSec.coerceAtLeast(0)
    return "%d:%02d:%02d".format(s / 3600, (s % 3600) / 60, s % 60)
}

internal fun formatMinutes(min: Int): String = if (min < 60) "${min}m" else "${min / 60}h ${min % 60}m"

/** Check in / check out, live session clock, streak and hours. */
@Composable
fun GymTimerCard(api: ApiClient) {
    val load = rememberLoad { api.visits() }
    var override by remember { mutableStateOf<VisitSummary?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    LoadView(load.state) { loaded ->
        val v = override ?: loaded
        var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
        LaunchedEffect(v.activeSince) { while (v.activeSince != null) { now = System.currentTimeMillis(); delay(1000) } }
        Section("Gym timer") {
            val since = v.activeSince
            if (since != null) Text(formatClock((now - since.toEpochMilli()) / 1000), style = MaterialTheme.typography.displaySmall)
            else Text("Not checked in", style = MaterialTheme.typography.titleLarge)
            Text("Streak ${v.streak} day${if (v.streak == 1) "" else "s"} (best ${v.bestStreak}) · today ${formatMinutes(v.todayMinutes)} · week ${formatMinutes(v.weekMinutes)} · ${v.totalHours} h total")
            val act: suspend () -> VisitSummary = if (since != null) api::checkOut else api::checkIn
            Button(enabled = !busy, onClick = {
                busy = true
                scope.launch {
                    runCatching { act() }.onSuccess { override = it; error = null }.onFailure { error = it.message }
                    busy = false
                }
            }) { Text(if (since != null) "Check out" else "I'm at the gym") }
            error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        }
    }
}

/** Water today with one-tap glasses; also syncs local reminder alarms with the server prefs. */
@Composable
fun WaterCard(api: ApiClient) {
    val context = LocalContext.current
    val load = rememberLoad { api.waterToday() }
    var override by remember { mutableStateOf<WaterToday?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    LoadView(load.state) { loaded ->
        val w = override ?: loaded
        LaunchedEffect(w) {
            WaterReminder.sync(context, WaterPrefs.parse(w.remindersOn, w.everyMin, w.start, w.end), w.totalMl >= w.goalMl, w.lastDrinkAt)
        }
        Section("Water") {
            Text("${"%.1f".format(w.totalMl / 1000.0)} / ${"%.1f".format(w.goalMl / 1000.0)} L · ${w.glasses} of ${w.glassesGoal} glasses")
            LinearProgressIndicator(progress = { (w.totalMl.toFloat() / w.goalMl).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(250, 500).forEach { ml ->
                    OutlinedButton(enabled = !busy, onClick = {
                        busy = true
                        scope.launch { runCatching { api.addWater(ml) }.onSuccess { override = it }; busy = false }
                    }) { Text("+$ml ml") }
                }
            }
            Text(if (w.remindersOn) "Reminders every ${w.everyMin} min, ${w.start}–${w.end}. They work offline." else "Reminders are off (change them on the website's Health page).", style = MaterialTheme.typography.bodySmall)
        }
    }
}

