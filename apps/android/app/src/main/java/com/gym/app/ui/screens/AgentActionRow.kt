package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.gym.app.data.AgentAction

/** What a coach change's status reads as under the summary. */
fun agentStatusText(a: AgentAction): String {
    val base = when (a.status) {
        "applied" -> "Done"
        "undone" -> "Undone"
        "rejected" -> "Declined"
        "failed" -> "Couldn't do it"
        "expired" -> "Expired"
        else -> "Waiting for you"
    }
    return base + (if (a.autoApplied) " (auto)" else "") + (a.error?.let { ": $it" } ?: "")
}

/** One change from the coach: Apply / No thanks while proposed, Undo once applied (when it can be undone). */
@Composable
fun AgentActionRow(a: AgentAction, answeredLater: Boolean, onOp: (String) -> Unit) {
    val crossed = a.status == "undone" || a.status == "rejected"
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(a.summary, style = MaterialTheme.typography.bodyMedium, textDecoration = if (crossed) TextDecoration.LineThrough else null)
        when {
            a.status == "proposed" && answeredLater -> Text("Answered below.", style = MaterialTheme.typography.bodySmall)
            a.status == "proposed" -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (a.effect == "destructive") {
                    Button(onClick = { onOp("apply") }, colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error)) { Text("Yes, do it") }
                } else {
                    Button(onClick = { onOp("apply") }) { Text("Apply") }
                }
                OutlinedButton(onClick = { onOp("reject") }) { Text("No thanks") }
            }
            else -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(agentStatusText(a), style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                if (a.canUndo) OutlinedButton(onClick = { onOp("undo") }) { Text("Undo") }
            }
        }
    }
}
