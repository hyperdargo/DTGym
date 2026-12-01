package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.data.DayOverrideOffer
import com.gym.app.data.AgentAction
import com.gym.app.data.ScheduleChangeOffer
import com.gym.app.data.LogWorkoutOffer
import com.gym.app.data.Parse
import com.gym.app.ui.AppState
import com.gym.app.ui.ChatLine
import kotlinx.coroutines.launch

private val SUGGESTIONS = listOf(
    "What is today's workout?",
    "Show my weekly routine",
    "Make Tuesday legs only",
    "Only 3 chest and 3 shoulder today",
    "How am I progressing?",
    "I did today's workout in 1 hour, save it",
)

/**
 * AI Coach chat. Replies stream from the backend; the app never contacts the AI provider.
 * The conversation lives in [AppState] (survives tab switches) and is restored from the server's
 * history when the app starts, so it no longer vanishes.
 */
@Composable
fun CoachScreen(api: ApiClient, state: AppState) {
    var input by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val lines = state.chat

    LaunchedEffect(Unit) {
        if (state.chatLoaded || lines.isNotEmpty()) return@LaunchedEffect
        runCatching {
            val id = api.latestThreadId() ?: return@runCatching
            val history = api.threadMessages(id)
            state.threadId = id
            state.chat = history.map { m -> ChatLine(m.fromMember, if (m.fromMember) m.text else Parse.plain(m.text), m.dayOverride, m.weeklyPlan, m.logWorkout, schedule = m.schedule, agent = m.agent) }
        }
        state.chatLoaded = true
    }
    LaunchedEffect(lines.size, lines.lastOrNull()?.text?.length) { if (lines.isNotEmpty()) listState.scrollToItem(lines.lastIndex) }

    fun replaceLast(fn: (ChatLine) -> ChatLine) { state.chat = state.chat.dropLast(1) + fn(state.chat.last()) }

    fun send(text: String) {
        val message = text.trim()
        if (message.isEmpty() || busy) return
        input = ""
        busy = true
        state.chat = state.chat + ChatLine(true, message) + ChatLine(false, "")
        scope.launch {
            runCatching {
                api.coachStream(message, state.threadId).collect { e ->
                    when (e.type) {
                        "meta" -> {
                            state.threadId = e.threadId ?: state.threadId
                            replaceLast { it.copy(offer = e.dayOverride, plan = e.weeklyPlan, log = e.logWorkout, schedule = e.schedule) }
                        }
                        "delta" -> replaceLast { it.copy(text = it.text + e.text.orEmpty()) }
                        "done" -> e.agent?.let { items -> replaceLast { it.copy(agent = items) } }
                        "error" -> replaceLast { it.copy(text = e.error ?: "The AI coach is temporarily unavailable.") }
                    }
                }
                replaceLast { it.copy(text = Parse.plain(it.text)) }
            }.onFailure { err -> replaceLast { it.copy(text = err.message ?: "The AI coach is temporarily unavailable.") } }
            busy = false
        }
    }

    fun answer(index: Int, offer: DayOverrideOffer, apply: Boolean) {
        scope.launch {
            val result = runCatching { if (apply) api.applyDayOverride(offer.id) else api.dismissDayOverride(offer.id) }
            val note = when {
                result.isFailure -> "Couldn't update: ${result.exceptionOrNull()?.message ?: "try again"}"
                apply -> "Done. ${offer.dayName} now uses \"${offer.title}\"."
                else -> "Kept your trainer's plan."
            }
            state.chat = state.chat.mapIndexed { i, l -> if (i == index) l.copy(offerState = note) else l }
        }
    }

    /** Apply / Undo for a rest day, shift, move or swap; "No thanks" just closes the card. */
    fun scheduleOp(index: Int, offer: ScheduleChangeOffer, op: String?) {
        scope.launch {
            val result = if (op == null) Result.success(Unit) else runCatching { api.scheduleChange(offer.ids, op) }
            val next = when {
                result.isFailure -> offer
                op == "apply" -> offer.copy(status = "applied")
                op == "dismiss" -> offer.copy(status = "undone")
                else -> offer.copy(status = "declined")
            }
            val note = result.exceptionOrNull()?.let { "Couldn't update: ${it.message ?: "try again"}" }
            state.chat = state.chat.mapIndexed { i, l -> if (i == index) l.copy(schedule = next, offerState = note) else l }
        }
    }

    /** Apply / No thanks / Undo for one coach change (index = chat line, item = which change). */
    fun agentOp(index: Int, item: AgentAction, op: String) {
        scope.launch {
            val result = runCatching { api.agentAction(item.id, op) }
            state.chat = state.chat.mapIndexed { i, l ->
                if (i != index) l else l.copy(
                    agent = l.agent?.map { a -> if (a.id == item.id) result.getOrDefault(a) else a },
                    offerState = result.exceptionOrNull()?.let { "Couldn't update: ${it.message ?: "try again"}" },
                )
            }
        }
    }

    fun saveLog(index: Int, log: LogWorkoutOffer, save: Boolean) {
        scope.launch {
            val note = if (!save) "Not saved." else runCatching { api.logCompleted(log) }.fold(
                { (kcal, tomorrow) -> "Saved. " + (kcal?.let { "About $it kcal burned. " } ?: "") + (tomorrow ?: "See it on the Progress tab.") },
                { e -> if (e.message.orEmpty().contains("already saved", ignoreCase = true)) "Already saved. See it on the Progress tab." else "Couldn't save: ${e.message ?: "try again"}" },
            )
            state.chat = state.chat.mapIndexed { i, l -> if (i == index) l.copy(offerState = note) else l }
        }
    }

    Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("AI Coach", style = MaterialTheme.typography.headlineMedium, modifier = Modifier.weight(1f))
            if (lines.isNotEmpty()) TextButton(onClick = { state.chat = emptyList(); state.threadId = null }) { Text("New chat") }
        }
        Text("Guidance only, not medical advice. For pain or injury, see a healthcare professional.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        LazyColumn(Modifier.weight(1f), state = listState, verticalArrangement = Arrangement.spacedBy(8.dp)) {
            itemsIndexed(lines) { index, line ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = if (line.fromMember) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh),
                    modifier = Modifier.fillMaxWidth(if (line.fromMember) 0.88f else 1f).padding(start = if (line.fromMember) 36.dp else 0.dp),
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
                        line.plan?.let { UsePlanButton(api, it.name, it.schedule, it.replacesTrainerPlan) }
                        line.schedule?.let { sc ->
                            // A "yes" or "undo" typed later already answered this proposal.
                            val answeredLater = sc.status == "proposed" && lines.drop(index + 1).any { l ->
                                l.schedule?.let { it.status != "proposed" && it.ids.any(sc.ids::contains) } == true
                            }
                            when {
                                answeredLater -> Text("Answered below.", style = MaterialTheme.typography.bodySmall)
                                else -> when (sc.status) {
                                "proposed" -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(onClick = { scheduleOp(index, sc, "apply") }) { Text("Apply") }
                                    OutlinedButton(onClick = { scheduleOp(index, sc, null) }) { Text("No thanks") }
                                }
                                "applied" -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("Schedule updated.", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                                    OutlinedButton(onClick = { scheduleOp(index, sc, "dismiss") }) { Text("Undo") }
                                }
                                "undone" -> Text("Back to your trainer's plan.", style = MaterialTheme.typography.bodySmall)
                                else -> Text("Kept your current schedule.", style = MaterialTheme.typography.bodySmall)
                                }
                            }
                        }
                        line.agent?.let { items ->
                            items.forEach { a ->
                                // A "yes" or "undo" typed later already answered this proposal.
                                val answeredLater = a.status == "proposed" && lines.drop(index + 1).any { l -> l.agent?.any { it.id == a.id && it.status != "proposed" } == true }
                                AgentActionRow(a, answeredLater, onOp = { op -> agentOp(index, a, op) })
                            }
                        }
                        val log = line.log
                        if (log != null && line.offerState == null) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(onClick = { saveLog(index, log, true) }) { Text("Save workout") }
                                OutlinedButton(onClick = { saveLog(index, log, false) }) { Text("Not now") }
                            }
                        }
                        line.offerState?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
                    }
                }
            }
        }
        if (lines.isEmpty()) {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) { items(SUGGESTIONS) { s -> AssistChip(onClick = { send(s) }, label = { Text(s) }) } }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(input, { input = it.take(2000) }, Modifier.weight(1f), placeholder = { Text("Ask your coach") })
            Button(enabled = !busy && input.isNotBlank(), onClick = { send(input) }) { Text("Send") }
        }
    }
}
