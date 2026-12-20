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
    implementation("com.google.zxing:core:3.5.3")
    implementation("androidx.activity:activity:1.10.1")
    implementation("androidx.camera:camera-camera2:1.4.2")
    implementation("androidx.camera:camera-lifecycle:1.4.2")
    implementation("androidx.camera:camera-view:1.4.2")
    implementation("com.google.mlkit:barcode-scanning:17.3.0")
}
