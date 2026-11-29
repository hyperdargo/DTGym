package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.data.Me
import com.gym.app.ui.components.Section
import kotlinx.coroutines.launch

/** Client-side checks that mirror the server's rules; null means OK. */
object AccountRules {
    private val EMAIL = Regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$")
    fun nameProblem(name: String): String? = if (name.trim().length !in 1..120) "Enter a name (up to 120 characters)." else null
    fun emailProblem(email: String, currentPassword: String): String? = when {
        !EMAIL.matches(email.trim()) -> "Enter a valid email."
        currentPassword.isEmpty() -> "Enter your current password to change email."
        else -> null
    }
    fun passwordProblem(current: String, new: String, confirm: String): String? = when {
        current.isEmpty() -> "Enter your current password."
        new.length < 10 -> "New password needs at least 10 characters."
        new.length > 200 -> "New password is too long (200 characters max)."
        new != confirm -> "The new passwords don't match."
        else -> null
    }
}

@Composable
fun AccountSection(api: ApiClient, me: Me, onChanged: (Me) -> Unit) {
    val scope = rememberCoroutineScope()
    var name by remember(me.name) { mutableStateOf(me.name) }
    var email by remember(me.email) { mutableStateOf(me.email) }
    var emailPassword by remember { mutableStateOf("") }
    var current by remember { mutableStateOf("") }
    var next by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var message by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    fun run(check: String?, ok: String, action: suspend () -> Unit) {
        if (check != null) { message = check; return }
        busy = true
        scope.launch {
            message = runCatching { action() }.fold({ ok }, { it.message ?: "Something went wrong." })
            busy = false
        }
    }

    Section("My account") {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Signed in as ${me.email}", style = MaterialTheme.typography.bodySmall)
            OutlinedTextField(name, { name = it }, label = { Text("Name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedButton(enabled = !busy && name.trim() != me.name, onClick = {
                run(AccountRules.nameProblem(name), "Name saved.") { onChanged(api.updateName(name.trim())) }
            }) { Text("Save name") }

            HorizontalDivider()
            OutlinedTextField(email, { email = it }, label = { Text("Email") }, singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email), modifier = Modifier.fillMaxWidth())
            OutlinedTextField(emailPassword, { emailPassword = it }, label = { Text("Current password") }, singleLine = true,
                visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
            OutlinedButton(enabled = !busy && email.trim() != me.email, onClick = {
                run(AccountRules.emailProblem(email, emailPassword), "Email changed. Use it next time you sign in.") {
                    api.changeEmail(email.trim(), emailPassword)
                    emailPassword = ""
                    onChanged(api.me())
                }
            }) { Text("Change email") }

            HorizontalDivider()
            OutlinedTextField(current, { current = it }, label = { Text("Current password") }, singleLine = true,
                visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
            OutlinedTextField(next, { next = it }, label = { Text("New password (10+ characters)") }, singleLine = true,
                visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
            OutlinedTextField(confirm, { confirm = it }, label = { Text("Confirm new password") }, singleLine = true,
                visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
            OutlinedButton(enabled = !busy, onClick = {
                run(AccountRules.passwordProblem(current, next, confirm), "Password changed.") {
                    api.changePassword(current, next)
                    current = ""; next = ""; confirm = ""
                }
            }) { Text("Change password") }
            Text("Passwords can't be recovered, so note the new one before you leave this page.", style = MaterialTheme.typography.bodySmall)
            message?.let { Text(it, color = MaterialTheme.colorScheme.primary) }
        }
    }
}
