plugins {
    id("com.android.application") version "8.10.1"
    id("org.jetbrains.kotlin.android") version "2.0.21"
}
val origin = providers.gradleProperty("prohorOrigin").orNull ?: "https://prohor.example.invalid"
val syntheticPilot = providers.gradleProperty("prohorSyntheticPilot").orNull == "true"
val realData = providers.gradleProperty("prohorRealData").orNull == "true"
val replaceReview = providers.gradleProperty("prohorReplaceReview").orNull == "true"
require(!replaceReview || (realData && origin == "https://prohor-main.vercel.app")) {
    "The in-place review upgrade is only for the approved main server"
}
require(!realData || (!syntheticPilot && origin != "https://prohor-connected-health-review.vercel.app" && origin != "https://prohor.example.invalid")) {
    "Real sync requires a separate approved HTTPS origin"
}
require(Regex("https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?").matches(origin)) { "Set prohorOrigin to an approved HTTPS origin without a path" }
android {
    namespace = "org.prohor.sync"
    compileSdk = 36
    defaultConfig {
        applicationId = "org.prohor.sync"
        minSdk = 28
        targetSdk = 35
        versionCode = 2
        versionName = "0.1.1"
        buildConfigField("String", "PROHOR_ORIGIN", "\"$origin\"")
        buildConfigField("boolean", "SYNTHETIC_PILOT", "false")
        buildConfigField("boolean", "REAL_DATA_ENABLED", realData.toString())
    }
    buildTypes.getByName("debug") {
        buildConfigField("boolean", "SYNTHETIC_PILOT", syntheticPilot.toString())
        if (replaceReview) applicationIdSuffix = ".wifipilot"
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
kotlin { jvmToolchain(17) }
dependencies {
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.health.connect:connect-client:1.1.0")
    implementation("androidx.work:work-runtime-ktx:2.10.1")
}
