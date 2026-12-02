plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
}

import java.util.Properties

// Release builds talk to production only. 1.4.7 shipped with the emulator address because the URL was
// a project-wide default, so it now lives per build type and release refuses anything but https.
val releaseApiBaseUrl = "https://gyms.ankitgupta.com.np"
val debugApiBaseUrl: String = (project.findProperty("gymDebugApiBaseUrl") as String?) ?: "http://10.0.2.2:4000"

/** Fails the build when a release URL could only work on a developer machine. */
fun requireProductionUrl(url: String) {
    val bad = listOf("10.0.2.2", "10.0.3.2", "127.0.0.1", "localhost", "0.0.0.0")
    require(url.startsWith("https://") && bad.none { url.contains(it) }) { "Release API URL must be public https, got: $url" }
}
requireProductionUrl(releaseApiBaseUrl)

// Release signing comes from apps/android/keystore.properties (gitignored; keystore kept outside the
// repo). Without it, assembleRelease produces an unsigned APK.
val signingProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "com.gym.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.gym.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 16
        versionName = "1.4.8"
    }

    signingConfigs {
        if (signingProps.getProperty("storeFile") != null) {
            create("release") {
                storeFile = file(signingProps.getProperty("storeFile"))
                storePassword = signingProps.getProperty("storePassword")
                keyAlias = signingProps.getProperty("keyAlias")
                keyPassword = signingProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        // Only the backend URL. No AI provider URL, key or server credential is ever compiled in.
        debug {
            buildConfigField("String", "API_BASE_URL", "\"$debugApiBaseUrl\"")
            manifestPlaceholders["networkConfig"] = "@xml/network_security_debug"
        }
        release {
            buildConfigField("String", "API_BASE_URL", "\"$releaseApiBaseUrl\"")
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            manifestPlaceholders["networkConfig"] = "@xml/network_security_release"
            signingConfigs.findByName("release")?.let { signingConfig = it }
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    testOptions { unitTests.isReturnDefaultValues = true }
}

// After every release build, scan the APK itself for development addresses and plain http
// (scripts/apk-url-check.mjs; publish-apk.sh runs the same check before uploading).
val verifyReleaseApkUrls by tasks.registering(Exec::class) {
    val apk = layout.buildDirectory.file("outputs/apk/release/app-release.apk")
    val script = rootProject.file("../../scripts/apk-url-check.mjs")
    commandLine("node", script.absolutePath, apk.get().asFile.absolutePath, releaseApiBaseUrl)
}
tasks.matching { it.name == "assembleRelease" }.configureEach { finalizedBy(verifyReleaseApkUrls) }

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.navigation.compose)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.material3)
    implementation(libs.compose.icons)
    implementation(libs.compose.tooling.preview)
    implementation(libs.coroutines.android)
    implementation(libs.okhttp)
    implementation(libs.androidsvg)
    testImplementation(libs.junit)
    testImplementation(libs.org.json)
}
