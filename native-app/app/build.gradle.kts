plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

val kakaoKey: String = providers.gradleProperty("KAKAO_NATIVE_APP_KEY").getOrElse("")
val apiUrl: String = providers.gradleProperty("API_URL").get()
val runNumber = (System.getenv("VERSION_CODE") ?: "0").toInt()

android {
    namespace = "com.vizney.contact"
    compileSdk = 37

    defaultConfig {
        applicationId = "com.vizney.contact"
        minSdk = 26
        targetSdk = 37
        versionCode = 1 + runNumber
        versionName = "0.1.$runNumber"
        buildConfigField("String", "API_URL", "\"$apiUrl\"")
        buildConfigField("String", "KAKAO_NATIVE_APP_KEY", "\"$kakaoKey\"")
        // 키가 없을 때도 매니페스트가 만들어지도록 자리만 채운다
        manifestPlaceholders["kakaoNativeAppKey"] = kakaoKey.ifEmpty { "none" }
    }

    signingConfigs {
        // 미리 보기 키: 저장소에 있고 암호도 공개다. 미리 보기 APK 와 카카오 키 해시를 늘 같게 하려는 용도다.
        // 플레이 스토어에 올리는 키(업로드 키)는 출시 때 따로 만들고 암호는 GitHub 비밀 값에만 둔다.
        create("preview") {
            storeFile = file("preview.keystore")
            storePassword = "contact-preview"
            keyAlias = "preview"
            keyPassword = "contact-preview"
        }
        create("upload") {
            val ks = System.getenv("KEYSTORE_FILE")
            if (ks != null) {
                storeFile = file(ks)
                storePassword = System.getenv("KEYSTORE_PASSWORD")
                keyAlias = System.getenv("KEYSTORE_ALIAS") ?: "upload"
                keyPassword = System.getenv("KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("preview")
        }
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName(if (System.getenv("KEYSTORE_FILE") != null) "upload" else "preview")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
        // 화면 캡처 테스트(Robolectric + Roborazzi)가 글꼴 같은 리소스를 읽는다
        unitTests.isIncludeAndroidResources = true
        unitTests.all {
            it.systemProperty("roborazzi.test.record", "true")
            it.maxHeapSize = "3g"
        }
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2026.08.00")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui-tooling-preview")
    debugImplementation("androidx.compose.ui:ui-tooling")
    implementation("androidx.activity:activity-compose:1.13.0")
    implementation("androidx.core:core-ktx:1.19.1")

    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")

    implementation("com.kakao.sdk:v2-user:2.+")

    testImplementation("junit:junit:4.13.2")
    // 디자인 시스템 화면 캡처 (build/shots/*.png)
    testImplementation(composeBom)
    testImplementation("androidx.compose.ui:ui-test-junit4")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation("io.github.takahirom.roborazzi:roborazzi:1.81.0")
    testImplementation("io.github.takahirom.roborazzi:roborazzi-compose:1.81.0")
}
