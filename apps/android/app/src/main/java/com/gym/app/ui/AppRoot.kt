package com.gym.app.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.FitnessCenter
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.automirrored.filled.LibraryBooks
import androidx.compose.material.icons.filled.MusicNote
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.gym.app.GymApplication
import com.gym.app.playback.PlayerConnection
import com.gym.app.ui.components.MiniPlayer
import com.gym.app.data.Me
import com.gym.app.ui.screens.AdminScreen
import com.gym.app.ui.screens.CoachScreen
import com.gym.app.ui.screens.ExerciseDetailScreen
import com.gym.app.ui.screens.ExercisesScreen
import com.gym.app.ui.screens.HomeScreen
import com.gym.app.ui.screens.LoginScreen
import com.gym.app.ui.screens.MusicScreen
import com.gym.app.ui.screens.ProfileScreen
import com.gym.app.ui.screens.WorkoutsScreen

private data class Tab(val route: String, val label: String, val icon: ImageVector)

private val ADMIN_TAB = Tab("admin", "Admin", Icons.Filled.AdminPanelSettings)

private val TABS = listOf(
    Tab("home", "Home", Icons.Filled.Home),
    Tab("workouts", "Workouts", Icons.Filled.FitnessCenter),
    Tab("exercises", "Exercises", Icons.AutoMirrored.Filled.LibraryBooks),
    Tab("music", "Music", Icons.Filled.MusicNote),
    Tab("profile", "Profile", Icons.Filled.Person),
)

@Composable
fun AppRoot(app: GymApplication, player: PlayerConnection) {
    var signedIn by remember { mutableStateOf(app.api.signedIn) }
    UpdatePrompt(app.api.serverBaseUrl) // also before sign-in, so nobody is stuck on an old build
    if (!signedIn) {
        LoginScreen(app.api) { signedIn = true }
        return
    }
    LaunchedEffect(Unit) { runCatching { player.connect() } }
    var me by remember { mutableStateOf<Me?>(null) }
    LaunchedEffect(Unit) { me = runCatching { app.api.me() }.getOrNull() }
    // Members see member tabs only; staff also get the admin dashboard.
    val tabs = if (me?.isStaff == true) TABS + ADMIN_TAB else TABS

    val nav = rememberNavController()
    val current = nav.currentBackStackEntryAsState().value?.destination?.route
    fun go(route: String) = nav.navigate(route) {
        popUpTo("home") { saveState = true }
        launchSingleTop = true
        restoreState = true
    }

    Scaffold(
        floatingActionButton = {
            if (current != "coach" && current != "admin") {
                ExtendedFloatingActionButton(onClick = { go("coach") }, icon = { Icon(Icons.Filled.AutoAwesome, null) }, text = { Text("AI Coach") })
            }
        },
        bottomBar = {
            Column {
                MiniPlayer(player)
                NavigationBar {
                    tabs.forEach { tab ->
                        NavigationBarItem(
                            selected = current == tab.route,
                            onClick = { go(tab.route) },
                            icon = { Icon(tab.icon, contentDescription = null) },
                            label = { Text(tab.label) },
                        )
                    }
                }
            }
        },
    ) { padding ->
        NavHost(nav, startDestination = "home", modifier = Modifier.padding(padding).consumeWindowInsets(padding).imePadding()) {
            composable("home") { HomeScreen(app.api, onCoach = { go("coach") }, onWorkout = { go("workouts") }) }
            composable("workouts") { WorkoutsScreen(app, player) }
            composable("exercises") { ExercisesScreen(app.api) { id -> nav.navigate("exercise/$id") } }
            composable("exercise/{id}", arguments = listOf(navArgument("id") { type = NavType.StringType })) { entry ->
                ExerciseDetailScreen(app.api, entry.arguments?.getString("id").orEmpty())
            }
            composable("music") { MusicScreen(app, player) }
            composable("coach") { CoachScreen(app.api) }
            composable("profile") {
                ProfileScreen(app, me, onMeChanged = { me = it }) {
                    app.api.signOut()
                    me = null
                    signedIn = false
                }
            }
            composable("admin") {
                if (me?.isStaff == true) AdminScreen(app.api, onLeave = { go("home") })
            }
        }
    }
}
