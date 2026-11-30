package com.gym.app.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material3.Card
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.gym.app.data.ApiClient
import com.gym.app.data.StatsOverview
import com.gym.app.ui.components.LoadView
import com.gym.app.ui.components.fmtKg
import com.gym.app.ui.components.rememberLoad

@Composable
fun ProgressScreen(api: ApiClient, onWeight: () -> Unit, onFood: () -> Unit) {
    var weeks by rememberSaveable { mutableStateOf(12) }
    val stats = rememberLoad(weeks) { api.stats(weeks) }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 96.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Progress", style = MaterialTheme.typography.headlineMedium)
        RangeChips(weeks) { weeks = it }
        LoadView(stats.state) { s ->
            KpiGrid(s)
            WeightLink(s, onWeight)
            FoodLink(onFood)
            StreakCard(s)
            WeeklyCard(s)
            MuscleCard(s)
            RecordsCard(s)
            s.achievements?.let { AchievementsCard(it) }
        }
    }
}

/** Opens the optional food log. */
@Composable
private fun FoodLink(onFood: () -> Unit) {
    Card(Modifier.fillMaxWidth().clickable(onClick = onFood)) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Food & calories", style = MaterialTheme.typography.titleMedium)
                Text("Log meals and see eaten, burned and remaining calories. Optional.", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** Weight and BMI live on their own screen; this card shows the headline and opens it. */
@Composable
private fun WeightLink(s: StatsOverview, onWeight: () -> Unit) {
    val w = s.weight
    Card(Modifier.fillMaxWidth().clickable(onClick = onWeight)) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Weight & BMI", style = MaterialTheme.typography.titleMedium)
                Text(
                    when {
                        w == null -> "Turn on weight tracking to log your weight and see your BMI."
                        w.latestKg == null -> "Log your first weight."
                        else -> buildString {
                            append("${fmtKg(w.latestKg)} kg")
                            w.changeKg?.let { append(" · ${if (it > 0) "+" else ""}${fmtKg(it)} kg since start") }
                            append(w.bmi?.let { " · BMI ${fmtKg(it)}" } ?: " · add height for BMI")
                        }
                    },
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
