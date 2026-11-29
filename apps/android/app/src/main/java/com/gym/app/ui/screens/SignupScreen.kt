package com.gym.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.imePadding
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import kotlinx.coroutines.launch

/** Pure form check, shared with tests. Returns an error message or null when the form is ready. */
internal fun signupProblem(name: String, email: String, password: String, confirm: String, acknowledged: Boolean): String? = when {
    name.isBlank() -> "Enter your name."
    !email.contains('@') || !email.substringAfter('@').contains('.') -> "Enter a valid email."
    password.length < 10 -> "Use at least 10 characters for your password."
    password != confirm -> "The passwords don't match."
    !acknowledged -> "Please confirm you understand your password can't be recovered."
    else -> null
}

/** Member self-signup. The account lives on the gym server, so it works on the website too. */
@Composable
fun SignupScreen(api: ApiClient, onSignedIn: () -> Unit, onBack: () -> Unit) {
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    var ack by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    Column(
        Modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
    ) {
        Text("Create your account", style = MaterialTheme.typography.headlineSmall)
        OutlinedTextField(name, { name = it.take(120) }, label = { Text("Name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        OutlinedTextField(email, { email = it.trim() }, label = { Text("Email") }, singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email), modifier = Modifier.fillMaxWidth())
        OutlinedTextField(password, { password = it.take(200) }, label = { Text("Password (10+ characters)") }, singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password), modifier = Modifier.fillMaxWidth())
        OutlinedTextField(confirm, { confirm = it.take(200) }, label = { Text("Confirm password") }, singleLine = true,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password), modifier = Modifier.fillMaxWidth())
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer), modifier = Modifier.fillMaxWidth()) {
            Text(
                "Save your password somewhere safe. It can't be recovered: DTGym has no \"forgot password\" option and no reset email. If you lose it, only your gym admin can set a new one.",
                modifier = Modifier.padding(12.dp),
                color = MaterialTheme.colorScheme.onErrorContainer,
            )
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Checkbox(checked = ack, onCheckedChange = { ack = it })
            Text("I understand my password can't be recovered and I've saved it.")
        }
        error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        Button(
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
            onClick = {
                val problem = signupProblem(name, email, password, confirm, ack)
                if (problem != null) { error = problem; return@Button }
                busy = true
                error = null
                scope.launch {
                    runCatching { api.register(name.trim(), email, password) }
                        .onSuccess { onSignedIn() }
                        .onFailure { error = it.message ?: "Could not create the account." }
                    busy = false
                }
            },
        ) { Text(if (busy) "Creating…" else "Create account") }
        TextButton(onClick = onBack, modifier = Modifier.fillMaxWidth()) { Text("Already have an account? Sign in") }
    }
}
