plugins {
    id("com.android.application")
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
    // Android 37.2 APIs: the newest Compose and AndroidX libraries need at least 37.1 to compile.
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig {
        applicationId = "com.brightolio.app"
        minSdk = 24
        targetSdk = 36
        versionCode = versionNumber
        versionName = "4.48.$versionNumber"
        buildConfigField("String", "BASE_URL", "\"$appHost\"")
        // The host Android verifies for App Links (links in texts and emails open the app).
        manifestPlaceholders["appLinkHost"] = appHost.removePrefix("https://").removePrefix("http://").substringBefore('/').substringBefore(':')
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
    testOptions {
        unitTests.isReturnDefaultValues = true
        unitTests.isIncludeAndroidResources = shots
    }
    // Screenshots of the real screens (Robolectric, a local fake API): `gradle -Pshots testDebugUnitTest --tests '*Shots*'`.
    // Kept out of the normal build so CI does not download the Robolectric Android images.
    if (shots) sourceSets["test"].kotlin.directories.add("src/shots/java")
}

dependencies {
    val bom = platform("androidx.compose:compose-bom:2026.12.00")
    implementation(bom)
    implementation("androidx.core:core-ktx:1.20.0")
    implementation("androidx.activity:activity-compose:1.13.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.11.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.1")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.browser:browser:1.10.0")
    // A splash screen on every Android version, fingerprint / face app lock, and in-app updates from Google Play.
    implementation("androidx.core:core-splashscreen:1.2.0")
    // Installs the libraries' ahead-of-time compile profiles (Compose ships its own), also for the downloaded APK: a faster first start.
    implementation("androidx.profileinstaller:profileinstaller:1.4.1")
    implementation("androidx.fragment:fragment-ktx:1.9.2")
    implementation("androidx.biometric:biometric:1.4.0")
    // "Continue with Google" with the phone's account picker (GoogleSignIn.kt).
    implementation("androidx.credentials:credentials:1.6.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.6.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.2.1")
    implementation("com.google.android.play:app-update-ktx:2.1.0")
    // Plans paid through Google Play (PlayBilling.kt): Google Play Billing, the owner's choice for the Play Store app (OWN-23).
    implementation("com.android.billingclient:billing-ktx:8.3.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.11.0")
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")
    testImplementation("junit:junit:4.13.2")
    // The real org.json on the JVM (Android's copy is only a stub in unit tests), for the parsing tests.
    testImplementation("org.json:json:20240303")
    if (shots) {
        testImplementation("org.robolectric:robolectric:4.18.1")
        testImplementation("androidx.compose.ui:ui-test-junit4")
        debugImplementation("androidx.compose.ui:ui-test-manifest")
    }
}
