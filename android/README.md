# Android client

The Android project now includes a native Wi-Fi connection screen for devices running Android 10 (API 29) or newer.

## Join Wi-Fi or a phone hotspot

1. Open `android/` in Android Studio with Android SDK 35 installed, or build with Gradle 8.9 and JDK 17: `gradle -p android assembleDebug`.
2. Install the debug APK on a physical Android device.
3. Enter the Wi-Fi/hotspot SSID and, for WPA2 networks, the password. Tap **Connect this app to Wi-Fi** and approve Android's system connection prompt. Alternatively tap **Open phone Wi-Fi settings** to join a network for the whole phone.

The Android build CI uploads a debug APK as an artifact on [Android workflow runs](https://github.com/AjeetBuild/worldnet-/actions/workflows/android.yml). Download `worldnet-android-debug` from a successful run. This unsigned-for-release debug build is for testing only.

Android owns the consent UI. The app does not discover nearby networks, store passwords, bypass Wi-Fi authentication, or silently change network settings. The `WifiNetworkSpecifier` path selects a temporary network for this app only; other apps may continue to use the phone's default network. A confirmed network callback does not prove that the hotspot has internet access. WPA3 and saved/global connections should be selected in Android Wi-Fi settings.

This feature connects the phone to an existing local Wi-Fi access point. It does **not** create a hotspot, enable tethering, route internet to another user's device, or establish a VPN.

## Still planned

- Authenticate against the WorldNet API over HTTPS and register/revoke the Android device.
- Add approved pairing requests.
- Implement Android `VpnService.prepare()` consent and foreground service only after an authenticated gateway and real traffic-routing data plane are available.
- Test background execution, battery behavior, carriers, Wi-Fi networks, and supported Android versions on physical devices.

Never build a fake VPN state or direct the TUN interface into a black hole. Remote internet-sharing status remains **“VPN Infrastructure Not Configured.”** See [architecture stages](../docs/ARCHITECTURE.md) and [security requirements](../docs/SECURITY.md).
