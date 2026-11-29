package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.data.DayOverrideOffer
import androidx.compose.material3.OutlinedButton
import kotlinx.coroutines.launch

data class ChatLine(val fromMember: Boolean, val text: String, val offer: DayOverrideOffer? = null, val offerState: String? = null)

private val SUGGESTIONS = listOf("What is today's workout?", "Only 3 chest and 3 shoulder today", "How am I progressing?")

/** AI Coach chat. Replies stream from the backend; the app never contacts the AI provider. */
@Composable
fun CoachScreen(api: ApiClient) {
    var lines by remember { mutableStateOf(listOf<ChatLine>()) }
    var input by remember { mutableStateOf("") }
    var threadId by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    LaunchedEffect(lines.size, lines.lastOrNull()?.text?.length) { if (lines.isNotEmpty()) listState.scrollToItem(lines.lastIndex) }

    fun send(text: String) {
        val message = text.trim()
        if (message.isEmpty() || busy) return
        input = ""
        busy = true
        lines = lines + ChatLine(true, message) + ChatLine(false, "")
        scope.launch {
            runCatching {
                api.coachStream(message, threadId).collect { e ->
                    when (e.type) {
                        "meta" -> {
                            threadId = e.threadId ?: threadId
                            if (e.dayOverride != null) lines = lines.dropLast(1) + lines.last().copy(offer = e.dayOverride)
                        }
                        "delta" -> lines = lines.dropLast(1) + ChatLine(false, lines.last().text + e.text.orEmpty())
                        "error" -> lines = lines.dropLast(1) + ChatLine(false, e.error ?: "The AI coach is temporarily unavailable.")
                    }
                }
            }.onFailure { lines = lines.dropLast(1) + ChatLine(false, it.message ?: "The AI coach is temporarily unavailable.") }
            busy = false
        }
    }

    fun answer(index: Int, offer: DayOverrideOffer, apply: Boolean) {
        scope.launch {
            val result = runCatching { if (apply) api.applyDayOverride(offer.id) else api.dismissDayOverride(offer.id) }
            val state = when {
                result.isFailure -> "Couldn't update: ${result.exceptionOrNull()?.message ?: "try again"}"
                apply -> "Done. ${offer.dayName} now uses \"${offer.title}\"."
                else -> "Kept your trainer's plan."
            }
            lines = lines.mapIndexed { i, l -> if (i == index) l.copy(offerState = state) else l }
        }
    }

    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("AI Coach", style = MaterialTheme.typography.headlineSmall)
        Text("Guidance only — not medical advice. For pain or injury, see a healthcare professional.", style = MaterialTheme.typography.bodySmall)
        LazyColumn(Modifier.weight(1f), state = listState, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            itemsIndexed(lines) { index, line ->
                Card(
                    colors = if (line.fromMember) CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer) else CardDefaults.cardColors(),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(line.text.ifEmpty { "…" })
                        val offer = line.offer
                        if (offer != null && line.offerState == null) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { answer(index, offer, true) }) { Text("Use this workout") }
                                OutlinedButton(onClick = { answer(index, offer, false) }) { Text("No thanks") }
                            }
                        }
                        line.offerState?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                    }
                }
            }
        }
        if (lines.isEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { SUGGESTIONS.take(2).forEach { s -> AssistChip(onClick = { send(s) }, label = { Text(s) }) } }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(input, { input = it.take(2000) }, Modifier.weight(1f), placeholder = { Text("Ask your coach") })
            Button(enabled = !busy && input.isNotBlank(), onClick = { send(input) }) { Text("Send") }
        }
    }
}
