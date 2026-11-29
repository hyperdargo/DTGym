package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.data.BodyAdjustmentOffer
import com.gym.app.data.BodyCheckIn
import com.gym.app.ui.components.Section
import com.gym.app.wellness.BodyCheckInReminder
import kotlinx.coroutines.launch

/**
 * Weekly weigh-in. Hidden unless body tracking is on (turned on from the website's Health page)
 * and a check-in is due. Logging a weight may return a tuned workout the member can accept.
 */
@Composable
fun BodyCheckInCard(api: ApiClient) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var state by remember { mutableStateOf<BodyCheckIn?>(null) }
    var result by remember { mutableStateOf<BodyAdjustmentOffer?>(null) }
    var logged by remember { mutableStateOf<Double?>(null) }
    var offerAnswer by remember { mutableStateOf<String?>(null) }
    var kg by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        runCatching { api.bodyCheckIn() }.onSuccess { state = it; BodyCheckInReminder.sync(context, it) }
    }

    if (logged != null) {
        Section("Weekly check-in") {
            Text("Thanks, logged $logged kg.")
            result?.let { r ->
                Text(r.message)
                val offer = r.offer
                if (offer != null && offerAnswer == null) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(onClick = { scope.launch { runCatching { api.applyDayOverride(offer.id) }.onSuccess { offerAnswer = "Done. ${offer.dayName} now uses \"${offer.title}\"." } } }) { Text("Use this workout") }
                        OutlinedButton(onClick = { scope.launch { runCatching { api.dismissDayOverride(offer.id) }; offerAnswer = "Kept your trainer's plan." } }) { Text("No thanks") }
                    }
                }
                offerAnswer?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            }
            state?.careNote?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
        }
        return
    }
    val s = state ?: return
    if (!s.due) return
    Section("Weekly check-in") {
        Text(s.prompt)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(kg, { kg = it.filter { c -> c.isDigit() || c == '.' }.take(5) }, Modifier.width(110.dp),
                label = { Text("kg") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal))
            Button(enabled = !busy, onClick = {
                val n = kg.toDoubleOrNull()
                if (n == null || n < 25 || n > 350) { error = "Enter a weight between 25 and 350 kg."; return@Button }
                busy = true
                scope.launch {
                    runCatching { api.logWeight(n) }
                        .onSuccess { (c, adj) -> state = c; result = adj; logged = n; BodyCheckInReminder.sync(context, c) }
                        .onFailure { error = it.message }
                    busy = false
                }
            }) { Text("Log & tune") }
        }
        TextButton(onClick = { scope.launch { runCatching { api.snoozeCheckIn() }.onSuccess { state = it } } }) { Text("Not now") }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
    }
}
