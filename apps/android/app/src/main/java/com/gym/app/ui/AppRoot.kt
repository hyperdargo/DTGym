package com.gym.app.ui

import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.LibraryBooks
import androidx.compose.material.icons.automirrored.filled.ShowChart
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.FitnessCenter
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.gym.app.GymApplication
import com.gym.app.data.Me
import com.gym.app.data.SESSION_EXPIRED_MESSAGE
import com.gym.app.ui.screens.AdminScreen
import com.gym.app.ui.screens.CoachScreen
import com.gym.app.ui.screens.ExerciseDetailScreen
import com.gym.app.ui.screens.ExercisesScreen
import com.gym.app.ui.screens.HomeScreen
import com.gym.app.ui.screens.LoginScreen
import com.gym.app.ui.screens.PlanEditorScreen
import com.gym.app.ui.screens.ProfileScreen
import com.gym.app.ui.screens.ProgressScreen
import com.gym.app.ui.screens.WeightScreen
import com.gym.app.ui.screens.FoodScreen
import com.gym.app.ui.screens.RoutineSetupScreen
import com.gym.app.ui.screens.WorkoutsScreen

private data class Tab(val route: String, val label: String, val icon: ImageVector)

private val ADMIN_TAB = Tab("admin", "Admin", Icons.Filled.AdminPanelSettings)

private val TABS = listOf(
    Tab("home", "Home", Icons.Filled.Home),
    Tab("workouts", "Workouts", Icons.Filled.FitnessCenter),
    Tab("exercises", "Exercises", Icons.AutoMirrored.Filled.LibraryBooks),
    Tab("progress", "Progress", Icons.AutoMirrored.Filled.ShowChart),
    Tab("profile", "Profile", Icons.Filled.Person),
)

@Composable
fun AppRoot(app: GymApplication) {
    var signedIn by remember { mutableStateOf(app.api.signedIn) }
    // Survives tab switches: the open workout and the coach chat.
    val state = remember { AppState() }
    // Any call that finds the session gone (refresh refused) ends up here: back to sign-in, kindly.
    val expired by app.api.sessionExpired.collectAsState()
    LaunchedEffect(expired) {
        if (expired && signedIn) {
            state.clearAll()
            signedIn = false
        }
    }
    UpdatePrompt(app.api.serverBaseUrl) // also before sign-in, so nobody is stuck on an old build
    if (!signedIn) {
        LoginScreen(app.api, notice = if (expired) SESSION_EXPIRED_MESSAGE else null) { signedIn = true }
        return
    }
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
            if (current in setOf("home", "workouts", "exercises", "progress")) {
                ExtendedFloatingActionButton(onClick = { go("coach") }, icon = { Icon(Icons.Filled.AutoAwesome, null) }, text = { Text("AI Coach") })
            }
        },
        bottomBar = {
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
        },
    ) { padding ->
        NavHost(nav, startDestination = "home", modifier = Modifier.padding(padding).consumeWindowInsets(padding).imePadding()) {
            composable("home") { HomeScreen(app.api, me, onCoach = { go("coach") }, onWorkout = { go("workouts") }, onProgress = { go("progress") }) }
            composable("workouts") {
                WorkoutsScreen(
                    app, state,
                    onOpenExercise = { id -> nav.navigate("exercise/$id") },
                    onEditWeek = { nav.navigate("plan-edit") },
                    onSetup = { nav.navigate("routine-setup") },
                )
            }
            composable("plan-edit") { PlanEditorScreen(app.api) { nav.popBackStack() } }
            composable("routine-setup") { RoutineSetupScreen(app.api) { nav.popBackStack() } }
            composable("exercises") { ExercisesScreen(app.api) { id -> nav.navigate("exercise/$id") } }
            composable("exercise/{id}", arguments = listOf(navArgument("id") { type = NavType.StringType })) { entry ->
                ExerciseDetailScreen(app.api, entry.arguments?.getString("id").orEmpty())
            }
            composable("progress") { ProgressScreen(app.api, onWeight = { nav.navigate("weight") }, onFood = { nav.navigate("food") }) }
            composable("weight") { WeightScreen(app.api) }
            composable("food") { FoodScreen(app.api) }
            composable("coach") { CoachScreen(app.api, state) }
            composable("profile") {
                ProfileScreen(app, me, onMeChanged = { me = it }) {
                    app.api.signOut()
                    state.clearAll()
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
