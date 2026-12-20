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

The WorldNet QR contains the hotspot SSID/password and a randomly generated eight-digit code that expires after ten minutes. The guest scans the QR, enters the code shown by the owner, and approves Android's connection prompt. The code only cross-checks the QR locally; it is **not** account authentication or cryptographic sender approval, and no server enforces one-use. The QR contains credentials in readable form: anyone who sees or photographs it can use them while the hotspot is active. Rotate the hotspot password after sharing if needed. Standard Wi-Fi QR codes can also be scanned, but they do not have a WorldNet pairing code.

Android owns hotspot activation and connection approval. The Share app cannot enable tethering itself; Android/OEM/carrier policy may prevent the hotspot from being enabled or sharing mobile data. The Receive app's `WifiNetworkSpecifier` connection is temporary and app-scoped. The callback confirms a network was selected, not that it has working internet. Open networks and WPA2 passwords are supported; use Android Wi-Fi settings for WPA3 or unsupported enterprise networks.

The Receiver can request a nearby Wi-Fi scan (Android may require Location permission/services and may throttle scans), shows Android-reported link capacity/RSSI, and displays the app UID's OS traffic counters since boot. Those counters are not per-peer or per-session usage. A one-time GPS reading is optional; when enabled before creating the QR, the sender's coordinates are included for the guest to compare with its own GPS fix. Location is not continuously shared. The within/beyond 1 km calculation is geographic distance only and does not indicate radio coverage or link quality.

## Long-range Wi-Fi hardware

Approximately 1 km is possible only with a suitable, legally operated outdoor point-to-point bridge or access-point system, clear line of sight/Fresnel clearance, correctly aligned directional antennas, compatible radio/client equipment, suitable channels and regulatory power limits. Trees, buildings, interference, antenna placement, weather and hardware can substantially reduce range. A phone must be within the access point's usable Wi-Fi coverage; the phone itself is not a 1 km repeater or router. For a bridge, configure the radios using the hardware vendor's management interface, create/provide an authorized Wi-Fi network at the client side, then join that network with the Receiver. WorldNet does not currently provision/configure bridge radios, mesh controllers, Wi-Fi Direct, or AP client lists. Verify actual throughput and coverage using the equipment's management tools and a real-device site survey.

This is **nearby hotspot credential sharing**, not remote internet sharing. It does not create a VPN tunnel, bypass Wi-Fi authentication, carrier restrictions, or network access controls. Login/signup, shared cloud accounts, server-approved devices, authenticated offline peer pairing, and interactive map display are not implemented in the Android apps. Do not treat the local eight-digit QR check as device authorization.

## Still planned

- Authenticate against the WorldNet API over HTTPS and register/revoke the Android device.
- Add approved pairing requests.
- Implement Android `VpnService.prepare()` consent and foreground service only after an authenticated gateway and real traffic-routing data plane are available.
- Test background execution, battery behavior, carriers, Wi-Fi networks, and supported Android versions on physical devices.

Never build a fake VPN state or direct the TUN interface into a black hole. Remote internet-sharing status remains **“VPN Infrastructure Not Configured.”** See [architecture stages](../docs/ARCHITECTURE.md) and [security requirements](../docs/SECURITY.md).
