package com.gym.app.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.gym.app.data.DayOverrideOffer
import com.gym.app.data.WeeklyPlanOffer
import com.gym.app.data.WorkoutSession
import com.gym.app.data.WorkoutSummary

/** A chat bubble; offers carry their own answered state. */
data class ChatLine(
    val fromMember: Boolean,
    val text: String,
    val offer: DayOverrideOffer? = null,
    val plan: WeeklyPlanOffer? = null,
    val log: com.gym.app.data.LogWorkoutOffer? = null,
    val offerState: String? = null,
    val schedule: com.gym.app.data.ScheduleChangeOffer? = null,
    val agent: List<com.gym.app.data.AgentAction>? = null,
)

/**
 * State that must survive switching tabs: the open workout and the coach conversation.
 * Held once in AppRoot (screens are recreated on every tab switch).
 */
class AppState {
    var session by mutableStateOf<WorkoutSession?>(null)
    var summary by mutableStateOf<WorkoutSummary?>(null)
    /** exerciseId → (kg, reps) typed into the log row. */
    var drafts by mutableStateOf<Map<String, Pair<String, String>>>(emptyMap())

    var chat by mutableStateOf<List<ChatLine>>(emptyList())
    var threadId by mutableStateOf<String?>(null)
    var chatLoaded by mutableStateOf(false)

    fun clearAll() {
        session = null; summary = null; drafts = emptyMap(); chat = emptyList(); threadId = null; chatLoaded = false
    }
}
