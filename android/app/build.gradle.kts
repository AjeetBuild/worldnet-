plugins {
    id("com.android.application")
}

android {
    namespace = "com.worldnet.hotspot"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.worldnet.hotspot"
        minSdk = 29
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
    }

    flavorDimensions += "role"
    productFlavors {
        create("share") {
            dimension = "role"
            applicationIdSuffix = ".share"
            versionNameSuffix = "-share"
            resValue("string", "app_name", "WorldNet Hotspot Share")
        }
        create("receive") {
            dimension = "role"
            applicationIdSuffix = ".receive"
            versionNameSuffix = "-receive"
            resValue("string", "app_name", "WorldNet Hotspot Receive")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = true
    }
}

dependencies {
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
    implementation("com.google.zxing:core:3.5.3")
}
