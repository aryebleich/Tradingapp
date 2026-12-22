plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// The site the app talks to (the APP_URL repository variable) and the build number.
// Default: the main address, served by the Oracle server (never the old Render one).
val appHost: String = (System.getenv("APP_HOST") ?: "").ifBlank { "app.brightolio.com" }.trimEnd('/')
    .let { if (it.startsWith("http")) it else "https://$it" }
val shots: Boolean = project.hasProperty("shots")
val versionNumber: Int = (System.getenv("VERSION_CODE") ?: "1").toIntOrNull() ?: 1

android {
    namespace = "com.brightolio.app"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.brightolio.app"
        minSdk = 24
        targetSdk = 36
        versionCode = versionNumber
        versionName = "3.9.$versionNumber"
        buildConfigField("String", "BASE_URL", "\"$appHost\"")
    }
    buildFeatures { compose = true; buildConfig = true }
    buildTypes {
        // R8 shrinks the app and removes unused code (a smaller, faster download from Google Play).
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
        // java.time on Android 7 (API 24-25) too.
        isCoreLibraryDesugaringEnabled = true
    }
    kotlinOptions { jvmTarget = "17" }
    testOptions {
        unitTests.isReturnDefaultValues = true
        unitTests.isIncludeAndroidResources = shots
    }
    // Screenshots of the real screens (Robolectric, a local fake API): `gradle -Pshots testDebugUnitTest --tests '*Shots*'`.
    // Kept out of the normal build so CI does not download the Robolectric Android images.
    if (shots) sourceSets["test"].java.srcDir("src/shots/java")
}

dependencies {
    val bom = platform("androidx.compose:compose-bom:2024.10.01")
    implementation(bom)
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.browser:browser:1.8.0")
    // A splash screen on every Android version, fingerprint / face app lock, and in-app updates from Google Play.
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.fragment:fragment-ktx:1.8.5")
    implementation("androidx.biometric:biometric:1.1.0")
    // "Continue with Google" with the phone's account picker (GoogleSignIn.kt).
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation("com.google.android.play:app-update-ktx:2.1.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.3")
    testImplementation("junit:junit:4.13.2")
    // The real org.json on the JVM (Android's copy is only a stub in unit tests), for the parsing tests.
    testImplementation("org.json:json:20240303")
    if (shots) {
        testImplementation("org.robolectric:robolectric:4.14.1")
        testImplementation("androidx.compose.ui:ui-test-junit4")
        debugImplementation("androidx.compose.ui:ui-test-manifest")
    }
}
