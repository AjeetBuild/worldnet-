# Android hotspot QR apps

The Android project builds two distinct APK variants for Android 10 (API 29) and newer:

- **WorldNet Hotspot Share** — the hotspot owner enables Android's hotspot, enters its exact SSID/password, and displays a Wi-Fi QR code.
- **WorldNet Hotspot Receive** — the guest scans that QR and approves Android's Wi-Fi connection prompt.

## Build

With JDK 17, Gradle 8.9 and Android SDK 35 installed, run:

```sh
gradle -p android assembleShareDebug assembleReceiveDebug
```

The APKs are generated at:

- `android/app/build/outputs/apk/share/debug/app-share-debug.apk`
- `android/app/build/outputs/apk/receive/debug/app-receive-debug.apk`

The Android build CI uploads each APK as a separate artifact on [Android workflow runs](https://github.com/AjeetBuild/worldnet-/actions/workflows/android.yml). These debug builds are for testing, not Play Store distribution.

## Use on two phones

1. Install **Share** on the phone providing its hotspot and **Receive** on the other phone.
2. On the Share phone, tap **Turn on hotspot in phone settings**. Enable the phone's hotspot and note its exact network name and password.
3. Return to Share, enter those details, then tap **Create hotspot QR code**. Keep the phones nearby and show the QR only to the intended guest.
4. On Receive, tap **Scan hotspot QR code**, scan the displayed QR and approve Android's connection prompt.
5. To connect all phone apps rather than only WorldNet, use Android Wi-Fi settings. Android controls system-wide Wi-Fi and does not let an ordinary app silently switch the entire device network.

The QR contains the hotspot credentials in standard Wi-Fi QR format. The app does not send them to a server or save them, but anyone who sees or photographs the QR can use those credentials while the hotspot remains active. Rotate the hotspot password after sharing if needed.

Android owns hotspot activation and connection approval. The Share app cannot enable tethering itself; Android/OEM/carrier policy may prevent the hotspot from being enabled or sharing mobile data. The Receive app's `WifiNetworkSpecifier` connection is temporary and app-scoped. The callback confirms a network was selected, not that it has working internet. Open networks and WPA2 passwords are supported; use Android Wi-Fi settings for WPA3 or unsupported enterprise networks.

This is **nearby hotspot credential sharing**, not remote internet sharing. It does not create a VPN tunnel, bypass Wi-Fi authentication, carrier restrictions, or network access controls. Login/pairing to a remote WorldNet account is not part of this local QR flow because no Android authentication backend is deployed.

## Still planned

- Authenticate against the WorldNet API over HTTPS and register/revoke the Android device.
- Add approved pairing requests.
- Implement Android `VpnService.prepare()` consent and foreground service only after an authenticated gateway and real traffic-routing data plane are available.
- Test background execution, battery behavior, carriers, Wi-Fi networks, and supported Android versions on physical devices.

Never build a fake VPN state or direct the TUN interface into a black hole. Remote internet-sharing status remains **“VPN Infrastructure Not Configured.”** See [architecture stages](../docs/ARCHITECTURE.md) and [security requirements](../docs/SECURITY.md).
