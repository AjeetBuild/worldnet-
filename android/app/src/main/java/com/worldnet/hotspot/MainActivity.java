package com.worldnet.hotspot;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.wifi.WifiNetworkSpecifier;
import android.net.wifi.WifiManager;
import android.net.wifi.ScanResult;
import android.net.wifi.WifiInfo;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.net.TrafficStats;
import android.provider.Settings;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.text.InputType;
import android.text.InputFilter;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.widget.ImageView;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.WriterException;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;

import org.json.JSONException;
import org.json.JSONObject;

import java.security.SecureRandom;
import java.util.HashMap;
import java.util.Map;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

public final class MainActivity extends Activity {
    private static final int WIFI_PERMISSION_REQUEST = 41;
    private static final int QR_SCAN_REQUEST = 42;
    private static final int LOCATION_PERMISSION_REQUEST = 43;
    private static final long PAIRING_LIFETIME_MS = TimeUnit.MINUTES.toMillis(10);
    private static final int BACKGROUND = Color.rgb(8, 12, 24);
    private static final int PANEL = Color.rgb(17, 25, 42);
    private static final int TEXT = Color.rgb(235, 243, 255);
    private static final int MUTED = Color.rgb(142, 157, 181);
    private static final int ACCENT = Color.rgb(68, 139, 242);

    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private EditText ssidInput;
    private EditText passwordInput;
    private TextView statusView;
    private Button connectButton;
    private Button disconnectButton;
    private ImageView qrImage;
    private TextView infrastructureView;
    private TextView nearbyNetworksView;
    private TextView locationView;
    private EditText pairingCodeInput;
    private Button locationButton;
    private WifiManager wifiManager;
    private LocationListener locationListener;
    private boolean requestPending;
    private boolean shareLocationConsent;
    private String pendingLocationPurpose;
    private String currentPairingCode;
    private WifiQrData scannedWifi;
    private Location ownLocation;
    private LocationManager locationManager;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        connectivityManager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        wifiManager = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        setContentView(createContent());
        updateInfrastructureStatus();
        mainHandler.post(trafficStatsUpdater);
    }

    private View createContent() {
        boolean shareMode = isShareMode();
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(BACKGROUND);

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(24), dp(28), dp(24), dp(28));
        content.setGravity(Gravity.CENTER_HORIZONTAL);
        scroll.addView(content);

        TextView brand = text("WORLDNET HOTSPOT", 12, 0xFF75D9FF, true);
        brand.setLetterSpacing(0.18f);
        content.addView(brand, matchWrap());

        TextView title = text(shareMode ? "Share your hotspot" : "Join a hotspot", 28, TEXT, true);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = matchWrap();
        titleParams.topMargin = dp(15);
        content.addView(title, titleParams);

        TextView subtitle = text(
                shareMode
                        ? "Turn on your phone hotspot, then create a QR code for someone you trust."
                        : "Scan the hotspot QR code. Android will ask you to approve joining the network.",
                14, MUTED, false);
        subtitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subtitleParams = matchWrap();
        subtitleParams.topMargin = dp(8);
        content.addView(subtitle, subtitleParams);

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(18), dp(20), dp(18), dp(18));
        card.setBackground(rounded(PANEL, 16, 0x263E557A));
        LinearLayout.LayoutParams cardParams = matchWrap();
        cardParams.topMargin = dp(28);
        content.addView(card, cardParams);

        card.addView(label("Network name (SSID)"), matchWrap());
        ssidInput = input("e.g. Home Wi-Fi or Ajeet's Hotspot", false);
        addField(card, ssidInput);

        TextView passwordLabel = label("Wi-Fi password (leave blank for open networks)");
        LinearLayout.LayoutParams labelParams = matchWrap();
        labelParams.topMargin = dp(16);
        card.addView(passwordLabel, labelParams);
        passwordInput = input("Password", true);
        addField(card, passwordInput);

        if (shareMode) {
            Button hotspotSettings = button("Turn on hotspot in phone settings");
            hotspotSettings.setOnClickListener(view -> openHotspotSettings());
            LinearLayout.LayoutParams hotspotParams = matchWrap();
            hotspotParams.topMargin = dp(19);
            card.addView(hotspotSettings, hotspotParams);

            connectButton = button("Create hotspot QR code");
            connectButton.setOnClickListener(view -> showHotspotQr());
            LinearLayout.LayoutParams connectParams = matchWrap();
            connectParams.topMargin = dp(10);
            card.addView(connectButton, connectParams);

            qrImage = new ImageView(this);
            qrImage.setAdjustViewBounds(true);
            qrImage.setScaleType(ImageView.ScaleType.FIT_CENTER);
            qrImage.setBackground(rounded(Color.WHITE, 12, 0));
            qrImage.setPadding(dp(12), dp(12), dp(12), dp(12));
            qrImage.setVisibility(View.GONE);
            LinearLayout.LayoutParams qrParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, dp(280));
            qrParams.topMargin = dp(18);
            card.addView(qrImage, qrParams);

            locationButton = button("Enable one-time GPS location sharing");
            locationButton.setTextColor(TEXT);
            locationButton.setBackground(rounded(Color.rgb(36, 47, 66), 9, 0x554E617E));
            locationButton.setOnClickListener(view -> requestLocationForShare());
            LinearLayout.LayoutParams locationParams = matchWrap();
            locationParams.topMargin = dp(10);
            card.addView(locationButton, locationParams);
            locationView = text("Location sharing is off.", 12, MUTED, false);
            LinearLayout.LayoutParams locationTextParams = matchWrap();
            locationTextParams.topMargin = dp(8);
            card.addView(locationView, locationTextParams);
        } else {
            card.addView(label("Sender's 8-digit code"), matchWrap());
            pairingCodeInput = input("Enter the code shared by the hotspot owner", false);
            pairingCodeInput.setInputType(InputType.TYPE_CLASS_NUMBER);
            pairingCodeInput.setFilters(new InputFilter[]{new InputFilter.LengthFilter(8)});
            addField(card, pairingCodeInput);

            connectButton = button("Scan hotspot QR code");
            connectButton.setOnClickListener(view -> startQrScan());
            LinearLayout.LayoutParams scanParams = matchWrap();
            scanParams.topMargin = dp(19);
            card.addView(connectButton, scanParams);

            Button manualConnect = button("Validate code and connect");
            manualConnect.setTextColor(TEXT);
            manualConnect.setBackground(rounded(Color.rgb(36, 47, 66), 9, 0x554E617E));
            manualConnect.setOnClickListener(view -> requestWifiNetwork());
            LinearLayout.LayoutParams manualParams = matchWrap();
            manualParams.topMargin = dp(10);
            card.addView(manualConnect, manualParams);

            Button settingsButton = button("Open phone Wi-Fi settings");
            settingsButton.setTextColor(TEXT);
            settingsButton.setBackground(rounded(Color.rgb(36, 47, 66), 9, 0x554E617E));
            settingsButton.setOnClickListener(view -> openSystemWifiSettings());
            LinearLayout.LayoutParams settingsParams = matchWrap();
            settingsParams.topMargin = dp(10);
            card.addView(settingsButton, settingsParams);

            disconnectButton = button("Disconnect this app from Wi-Fi");
            disconnectButton.setTextColor(TEXT);
            disconnectButton.setBackground(rounded(Color.rgb(36, 47, 66), 9, 0x554E617E));
            disconnectButton.setEnabled(false);
            disconnectButton.setOnClickListener(view -> disconnectAppNetwork());
            LinearLayout.LayoutParams disconnectParams = matchWrap();
            disconnectParams.topMargin = dp(10);
            card.addView(disconnectButton, disconnectParams);

            Button scanNetworks = button("Find nearby Wi-Fi networks");
            scanNetworks.setTextColor(TEXT);
            scanNetworks.setBackground(rounded(Color.rgb(36, 47, 66), 9, 0x554E617E));
            scanNetworks.setOnClickListener(view -> scanNearbyNetworks());
            LinearLayout.LayoutParams scanNetworksParams = matchWrap();
            scanNetworksParams.topMargin = dp(10);
            card.addView(scanNetworks, scanNetworksParams);
            nearbyNetworksView = text("Nearby network discovery has not run yet.", 12, MUTED, false);
            LinearLayout.LayoutParams networksTextParams = matchWrap();
            networksTextParams.topMargin = dp(8);
            card.addView(nearbyNetworksView, networksTextParams);

            locationButton = button("Share my GPS location once");
            locationButton.setTextColor(TEXT);
            locationButton.setBackground(rounded(Color.rgb(36, 47, 66), 9, 0x554E617E));
            locationButton.setOnClickListener(view -> requestLocationForShare());
            LinearLayout.LayoutParams locationParams = matchWrap();
            locationParams.topMargin = dp(10);
            card.addView(locationButton, locationParams);
            locationView = text("Location sharing is off.", 12, MUTED, false);
            LinearLayout.LayoutParams locationTextParams = matchWrap();
            locationTextParams.topMargin = dp(8);
            card.addView(locationView, locationTextParams);
        }

        infrastructureView = text("Checking real network status…", 12, MUTED, false);
        infrastructureView.setLineSpacing(dp(3), 1f);
        LinearLayout.LayoutParams infrastructureParams = matchWrap();
        infrastructureParams.topMargin = dp(15);
        card.addView(infrastructureView, infrastructureParams);

        statusView = text(
                shareMode ? "Hotspot QR not created yet." : "Scan the QR shown by the hotspot owner.",
                13, MUTED, false);
        statusView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams statusParams = matchWrap();
        statusParams.topMargin = dp(16);
        card.addView(statusView, statusParams);

        TextView explanation = text(
                shareMode
                        ? "The hotspot owner must enable the phone hotspot first and enter its exact name and password above. The QR contains those Wi-Fi credentials; only show it to someone you trust."
                        : "After scanning, approve Android's connection prompt. This connects WorldNet's app traffic only; to connect the whole phone, use phone Wi-Fi settings and scan the QR with the camera if Android offers that option.",
                12, MUTED, false);
        explanation.setLineSpacing(dp(3), 1f);
        LinearLayout.LayoutParams explanationParams = matchWrap();
        explanationParams.topMargin = dp(21);
        content.addView(explanation, explanationParams);

        TextView limitation = text(
                shareMode
                        ? "WorldNet cannot turn on Android hotspot tethering itself. This is nearby Wi-Fi sharing, not remote internet sharing; the hotspot may use mobile data and carrier limits."
                        : "This joins a nearby Wi-Fi hotspot only. It does not create remote internet sharing or bypass a Wi-Fi password.",
                12, 0xFFE6B37D, false);
        limitation.setLineSpacing(dp(3), 1f);
        limitation.setPadding(dp(13), dp(12), dp(13), dp(12));
        limitation.setBackground(rounded(Color.rgb(36, 29, 27), 9, 0x33E6B37D));
        LinearLayout.LayoutParams limitationParams = matchWrap();
        limitationParams.topMargin = dp(16);
        content.addView(limitation, limitationParams);

        return scroll;
    }

    private TextView label(String value) {
        return text(value, 12, 0xFFC1CEE1, true);
    }

    private EditText input(String hint, boolean password) {
        EditText field = new EditText(this);
        field.setSingleLine(true);
        field.setTextSize(15);
        field.setTextColor(TEXT);
        field.setHintTextColor(0xFF687891);
        field.setHint(hint);
        field.setPadding(dp(13), dp(11), dp(13), dp(11));
        field.setBackground(rounded(Color.rgb(9, 15, 27), 8, 0x333C526F));
        if (password) {
            field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        } else {
            field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        }
        return field;
    }

    private void addField(LinearLayout parent, EditText field) {
        LinearLayout.LayoutParams params = matchWrap();
        params.topMargin = dp(7);
        parent.addView(field, params);
    }

    private Button button(String value) {
        Button button = new Button(this);
        button.setText(value);
        button.setAllCaps(false);
        button.setTextSize(14);
        button.setTextColor(Color.WHITE);
        button.setBackground(rounded(ACCENT, 9, 0));
        button.setMinHeight(dp(48));
        return button;
    }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        if (bold) view.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return view;
    }

    private GradientDrawable rounded(int fill, int radius, int stroke) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(fill);
        drawable.setCornerRadius(dp(radius));
        if (stroke != 0) drawable.setStroke(dp(1), stroke);
        return drawable;
    }

    private LinearLayout.LayoutParams matchWrap() {
        return new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void requestWifiNetwork() {
        String ssid = ssidInput.getText().toString().trim();
        String password = passwordInput.getText().toString();
        if (ssid.isEmpty()) {
            statusView.setText("Enter the Wi-Fi network name first.");
            statusView.setTextColor(0xFFFFA18F);
            return;
        }
        if (scannedWifi != null) {
            String enteredCode = pairingCodeInput == null ? "" : pairingCodeInput.getText().toString().trim();
            if (System.currentTimeMillis() > scannedWifi.expiresAt) {
                setStatus("This pairing QR expired. Ask the hotspot owner to create a new one.", 0xFFFFA18F);
                return;
            }
            if (!scannedWifi.pairingCode.equals(enteredCode)) {
                setStatus("The 8-digit code does not match the scanned QR.", 0xFFFFA18F);
                return;
            }
        }
        if (!password.isEmpty() && (password.length() < 8 || password.length() > 63)) {
            statusView.setText("WPA2 hotspot passwords must be 8 to 63 characters.");
            statusView.setTextColor(0xFFFFA18F);
            return;
        }
        if (requestPending) {
            statusView.setText("A Wi-Fi connection request is already in progress.");
            return;
        }
        if (!hasWifiPermission()) {
            requestPermissions(new String[]{requiredWifiPermission()}, WIFI_PERMISSION_REQUEST);
            return;
        }
        beginWifiRequest(ssid, password);
        passwordInput.setText("");
    }

    private boolean isShareMode() {
        return BuildConfig.FLAVOR.equals("share");
    }

    private void showHotspotQr() {
        String ssid = ssidInput.getText().toString().trim();
        String password = passwordInput.getText().toString();
        if (ssid.isEmpty()) {
            setStatus("Enter the exact hotspot network name (SSID).", 0xFFFFA18F);
            return;
        }
        if (!password.isEmpty() && (password.length() < 8 || password.length() > 63)) {
            setStatus("WPA2 hotspot passwords must be 8 to 63 characters.", 0xFFFFA18F);
            return;
        }

        currentPairingCode = String.format(Locale.US, "%08d", new SecureRandom().nextInt(100_000_000));
        long expiresAt = System.currentTimeMillis() + PAIRING_LIFETIME_MS;
        JSONObject pairing = new JSONObject();
        try {
            pairing.put("v", 1);
            pairing.put("ssid", ssid);
            pairing.put("password", password);
            pairing.put("pairingCode", currentPairingCode);
            pairing.put("expiresAt", expiresAt);
            if (shareLocationConsent && ownLocation != null) {
                JSONObject location = new JSONObject();
                location.put("latitude", ownLocation.getLatitude());
                location.put("longitude", ownLocation.getLongitude());
                location.put("accuracyMeters", ownLocation.getAccuracy());
                location.put("updatedAt", ownLocation.getTime());
                pairing.put("senderLocation", location);
            }
        } catch (JSONException exception) {
            setStatus("Could not prepare pairing details.", 0xFFFFA18F);
            return;
        }
        String payload = "WORLDNET_WIFI:" + pairing;
        try {
            Map<EncodeHintType, Object> hints = new HashMap<>();
            hints.put(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.M);
            hints.put(EncodeHintType.MARGIN, 2);
            com.google.zxing.common.BitMatrix matrix =
                    new QRCodeWriter().encode(payload, BarcodeFormat.QR_CODE, 720, 720, hints);
            Bitmap bitmap = Bitmap.createBitmap(720, 720, Bitmap.Config.ARGB_8888);
            for (int y = 0; y < 720; y++) {
                for (int x = 0; x < 720; x++) {
                    bitmap.setPixel(x, y, matrix.get(x, y) ? Color.BLACK : Color.WHITE);
                }
            }
            qrImage.setImageBitmap(bitmap);
            qrImage.setVisibility(View.VISIBLE);
            setStatus("Pairing code: " + currentPairingCode
                    + " · expires in 10 minutes. QR includes Wi-Fi credentials.", 0xFF79DDB7);
        } catch (WriterException exception) {
            setStatus("Could not create the hotspot QR code.", 0xFFFFA18F);
        }
    }

    private void startQrScan() {
        scannedWifi = null;
        startActivityForResult(new Intent(this, QrScanActivity.class), QR_SCAN_REQUEST);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != QR_SCAN_REQUEST) return;
        String contents = data == null ? null : data.getStringExtra(QrScanActivity.EXTRA_QR_CONTENTS);
        if (resultCode != RESULT_OK || contents == null) {
            setStatus("QR scan cancelled.", MUTED);
            return;
        }
        WifiQrData wifi = parseWifiQr(contents);
        if (wifi == null) {
            setStatus("This is not a supported WorldNet or standard Wi-Fi QR code.", 0xFFFFA18F);
            return;
        }
        ssidInput.setText(wifi.ssid);
        passwordInput.setText(wifi.password);
        scannedWifi = wifi;
        if (wifi.pairingCode != null) {
            if (wifi.expiresAt <= System.currentTimeMillis()) {
                setStatus("This pairing QR expired. Ask the hotspot owner to create a new one.", 0xFFFFA18F);
                return;
            }
            updateDistanceStatus();
            if (wifi.senderLatitude != null && wifi.senderLongitude != null) {
                setStatus("QR loaded. Enter the sender's 8-digit code, then tap Validate code and connect. "
                        + "Sender GPS: " + formatCoordinates(wifi.senderLatitude, wifi.senderLongitude)
                        + " · this is not Wi-Fi range.", 0xFF86CFFF);
            } else {
                setStatus("QR loaded. Enter the sender's 8-digit code, then tap Validate code and connect.",
                        0xFF86CFFF);
            }
            return;
        }
        if (!"WPA".equalsIgnoreCase(wifi.security) && !"WPA2".equalsIgnoreCase(wifi.security)
                && !"nopass".equalsIgnoreCase(wifi.security)) {
            setStatus("This QR uses unsupported Wi-Fi security. Use Android Wi-Fi settings.", 0xFFFFA18F);
        } else {
            requestWifiNetwork();
        }
    }

    private WifiQrData parseWifiQr(String raw) {
        if (raw != null && raw.startsWith("WORLDNET_WIFI:")) {
            try {
                JSONObject pairing = new JSONObject(raw.substring("WORLDNET_WIFI:".length()));
                if (pairing.optInt("v", -1) != 1) return null;
                String ssid = pairing.optString("ssid", "");
                String pairingCode = pairing.optString("pairingCode", "");
                long expiresAt = pairing.optLong("expiresAt", 0);
                if (ssid.isEmpty() || !pairingCode.matches("\\d{8}") || expiresAt <= 0) return null;
                JSONObject location = pairing.optJSONObject("senderLocation");
                Double latitude = location == null ? null : location.has("latitude")
                        ? location.getDouble("latitude") : null;
                Double longitude = location == null ? null : location.has("longitude")
                        ? location.getDouble("longitude") : null;
                Float accuracy = location == null ? null : location.has("accuracyMeters")
                        ? (float) location.getDouble("accuracyMeters") : null;
                Long locationUpdatedAt = location == null ? null : location.has("updatedAt")
                        ? location.getLong("updatedAt") : null;
                if (latitude != null && (!Double.isFinite(latitude) || latitude < -90 || latitude > 90)) return null;
                if (longitude != null && (!Double.isFinite(longitude) || longitude < -180 || longitude > 180)) return null;
                return new WifiQrData(ssid, pairing.optString("password", ""), "WPA",
                        pairingCode, expiresAt, latitude, longitude, accuracy, locationUpdatedAt);
            } catch (JSONException exception) {
                return null;
            }
        }
        if (raw == null || !raw.startsWith("WIFI:")) return null;
        Map<String, String> fields = new HashMap<>();
        StringBuilder key = new StringBuilder();
        StringBuilder value = new StringBuilder();
        boolean readingKey = true;
        boolean escaped = false;
        for (int i = 5; i < raw.length(); i++) {
            char character = raw.charAt(i);
            if (escaped) {
                value.append(character);
                escaped = false;
            } else if (character == '\\') {
                escaped = true;
            } else if (character == ':' && readingKey) {
                readingKey = false;
            } else if (character == ';') {
                if (key.length() > 0) fields.put(key.toString(), value.toString());
                key.setLength(0);
                value.setLength(0);
                readingKey = true;
                if (i + 1 < raw.length() && raw.charAt(i + 1) == ';') break;
            } else if (readingKey) {
                key.append(character);
            } else {
                value.append(character);
            }
        }
        String ssid = fields.get("S");
        String security = fields.get("T");
        if (ssid == null || ssid.isEmpty() || security == null) return null;
        return new WifiQrData(ssid, fields.get("P") == null ? "" : fields.get("P"), security,
                null, 0, null, null, null, null);
    }

    private void openHotspotSettings() {
        Intent intent = new Intent("android.settings.TETHER_SETTINGS");
        try {
            if (intent.resolveActivity(getPackageManager()) == null) {
                intent = new Intent(Settings.ACTION_SETTINGS);
            }
            startActivity(intent);
        } catch (RuntimeException exception) {
            setStatus("Open Android Settings and enable Personal Hotspot / Wi-Fi Hotspot.", 0xFFFFA18F);
        }
    }

    private void setStatus(String message, int color) {
        statusView.setText(message);
        statusView.setTextColor(color);
    }

    private void scanNearbyNetworks() {
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED) {
            pendingLocationPurpose = "scan";
            requestPermissions(new String[]{
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
            }, LOCATION_PERMISSION_REQUEST);
            return;
        }
        if (!wifiManager.isWifiEnabled()) {
            nearbyNetworksView.setText("Turn on Wi-Fi in Android settings to scan nearby access points.");
            return;
        }
        if (!wifiManager.startScan()) {
            nearbyNetworksView.setText("Android throttled or declined the scan. Wait briefly and try again.");
            return;
        }
        nearbyNetworksView.setText("Scanning nearby Wi-Fi networks…");
        mainHandler.postDelayed(() -> {
            try {
                StringBuilder results = new StringBuilder("Visible access points (not proof of joinability):\n");
                int count = 0;
                for (ScanResult result : wifiManager.getScanResults()) {
                    if (result.SSID == null || result.SSID.isEmpty()) continue;
                    if (count++ == 12) break;
                    results.append(result.SSID)
                            .append(" · ").append(result.level).append(" dBm")
                            .append(" · ").append(result.frequency).append(" MHz\n");
                }
                if (count == 0) results.append("No results. Check location permission/services and retry.");
                nearbyNetworksView.setText(results.toString().trim());
            } catch (SecurityException exception) {
                nearbyNetworksView.setText("Android denied Wi-Fi scan access. Check location permission.");
            }
        }, 2_500);
    }

    private void updateInfrastructureStatus() {
        Network network = connectivityManager.getActiveNetwork();
        NetworkCapabilities capabilities = network == null
                ? null : connectivityManager.getNetworkCapabilities(network);
        if (capabilities == null || !capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
            infrastructureView.setText("Access point: no active Wi-Fi network. Internet: not verified.");
            infrastructureView.setTextColor(MUTED);
            return;
        }

        StringBuilder status = new StringBuilder("Access point: Wi-Fi connected");
        status.append("\nInternet: ")
                .append(capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
                        ? "validated by Android" : "not validated");
        status.append("\nAdvertised link capacity: ↓")
                .append(capabilities.getLinkDownstreamBandwidthKbps())
                .append(" kbps / ↑")
                .append(capabilities.getLinkUpstreamBandwidthKbps())
                .append(" kbps (not measured throughput)");
        Object transportInfo = capabilities.getTransportInfo();
        if (transportInfo instanceof WifiInfo) {
            WifiInfo info = (WifiInfo) transportInfo;
            String ssid = info.getSSID();
            if (ssid != null && !ssid.equals("<unknown ssid>")) {
                status.append("\nNetwork: ").append(ssid.replace("\"", ""));
            }
            if (info.getRssi() > -127) {
                status.append("\nSignal: ").append(info.getRssi()).append(" dBm");
            }
            if (info.getLinkSpeed() > 0) {
                status.append(" · reported PHY link ").append(info.getLinkSpeed()).append(" Mbps");
            }
        }
        long rx = TrafficStats.getUidRxBytes(getApplicationInfo().uid);
        long tx = TrafficStats.getUidTxBytes(getApplicationInfo().uid);
        if (rx >= 0 && tx >= 0) {
            status.append("\nWorldNet app traffic since boot: ↓")
                    .append(formatBytes(rx)).append(" / ↑").append(formatBytes(tx));
        } else {
            status.append("\nPer-app traffic counters unavailable on this device.");
        }
        status.append("\nConnected clients: Android does not expose hotspot client lists to this app.");
        infrastructureView.setText(status.toString());
        infrastructureView.setTextColor(capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
                ? 0xFF79DDB7 : 0xFF86CFFF);
    }

    private String formatBytes(long bytes) {
        if (bytes < 1024) return bytes + " B";
        if (bytes < 1024 * 1024) return String.format(Locale.US, "%.1f KB", bytes / 1024d);
        if (bytes < 1024L * 1024L * 1024L) {
            return String.format(Locale.US, "%.1f MB", bytes / (1024d * 1024d));
        }
        return String.format(Locale.US, "%.2f GB", bytes / (1024d * 1024d * 1024d));
    }

    private void requestLocationForShare() {
        if (shareLocationConsent) {
            shareLocationConsent = false;
            if (locationListener != null) locationManager.removeUpdates(locationListener);
            locationListener = null;
            ownLocation = null;
            locationButton.setText(isShareMode()
                    ? "Enable one-time GPS location sharing" : "Share my GPS location once");
            locationView.setText("Location sharing is off. GPS was removed from the next QR.");
            if (qrImage != null) qrImage.setVisibility(View.GONE);
            return;
        }
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED) {
            pendingLocationPurpose = "location";
            requestPermissions(new String[]{
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
            }, LOCATION_PERMISSION_REQUEST);
            return;
        }
        startOneTimeLocation();
    }

    private void startOneTimeLocation() {
        if (!locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
            locationView.setText("Enable device Location/GPS in Android settings, then try again.");
            return;
        }
        shareLocationConsent = true;
        locationButton.setText("Stop sharing location");
        locationView.setText("Waiting for a GPS fix…");
        try {
            locationListener = new LocationListener() {
                @Override
                public void onLocationChanged(Location location) {
                    ownLocation = new Location(location);
                    locationManager.removeUpdates(this);
                    locationListener = null;
                    locationView.setText("GPS: " + formatCoordinates(location.getLatitude(), location.getLongitude())
                            + " · accuracy ±" + Math.round(location.getAccuracy()) + " m"
                            + " · updated " + android.text.format.DateFormat.format("HH:mm:ss", location.getTime()));
                    if (qrImage != null && currentPairingCode != null) {
                        setStatus("Location changed. Create a new QR to include the consented location.", 0xFF86CFFF);
                    }
                    updateDistanceStatus();
                }

                @Override
                public void onProviderDisabled(String provider) {
                    locationView.setText("GPS was turned off before a location fix.");
                }
            };
            locationManager.requestLocationUpdates(
                    LocationManager.GPS_PROVIDER, 0, 0, locationListener, Looper.getMainLooper());
        } catch (SecurityException exception) {
            shareLocationConsent = false;
            locationButton.setText(isShareMode()
                    ? "Enable one-time GPS location sharing" : "Share my GPS location once");
            locationView.setText("Android denied location permission.");
        } catch (IllegalArgumentException exception) {
            shareLocationConsent = false;
            locationView.setText("GPS provider is not available on this device.");
        }
    }

    private String formatCoordinates(double latitude, double longitude) {
        return String.format(Locale.US, "%.5f, %.5f", latitude, longitude);
    }

    private void updateDistanceStatus() {
        if (scannedWifi == null || scannedWifi.senderLatitude == null
                || scannedWifi.senderLongitude == null || ownLocation == null) {
            if (scannedWifi != null && scannedWifi.senderLatitude != null && ownLocation == null) {
                locationView.setText("Sender GPS: " + formatCoordinates(
                        scannedWifi.senderLatitude, scannedWifi.senderLongitude)
                        + ". Enable your GPS to calculate distance.");
            }
            return;
        }
        float[] distance = new float[1];
        Location.distanceBetween(ownLocation.getLatitude(), ownLocation.getLongitude(),
                scannedWifi.senderLatitude, scannedWifi.senderLongitude, distance);
        float totalAccuracy = ownLocation.getAccuracy()
                + (scannedWifi.senderAccuracy == null ? 0 : scannedWifi.senderAccuracy);
        String range = distance[0] + totalAccuracy < 1000 ? "Within 1 km"
                : distance[0] - totalAccuracy > 1000 ? "Beyond 1 km"
                : "Uncertain (GPS accuracy overlaps 1 km)";
        String senderUpdated = scannedWifi.senderLocationUpdatedAt == null ? "unknown"
                : android.text.format.DateFormat.format("HH:mm:ss", scannedWifi.senderLocationUpdatedAt).toString();
        locationView.setText(String.format(Locale.US, "Sender GPS: %s · updated %s · Receiver GPS: %s"
                + " · distance %.0f m (%.2f km) · %s · combined accuracy ±%.0f m."
                + " GPS distance does not indicate Wi-Fi coverage.",
                formatCoordinates(scannedWifi.senderLatitude, scannedWifi.senderLongitude),
                senderUpdated,
                formatCoordinates(ownLocation.getLatitude(), ownLocation.getLongitude()),
                distance[0], distance[0] / 1000d, range, totalAccuracy));
    }

    private final Runnable trafficStatsUpdater = new Runnable() {
        @Override
        public void run() {
            if (infrastructureView != null) updateInfrastructureStatus();
            mainHandler.postDelayed(this, 5_000);
        }
    };

    private static final class WifiQrData {
        final String ssid;
        final String password;
        final String security;
        final String pairingCode;
        final long expiresAt;
        final Double senderLatitude;
        final Double senderLongitude;
        final Float senderAccuracy;
        final Long senderLocationUpdatedAt;

        WifiQrData(String ssid, String password, String security, String pairingCode,
                   long expiresAt, Double senderLatitude, Double senderLongitude,
                   Float senderAccuracy, Long senderLocationUpdatedAt) {
            this.ssid = ssid;
            this.password = password;
            this.security = security;
            this.pairingCode = pairingCode;
            this.expiresAt = expiresAt;
            this.senderLatitude = senderLatitude;
            this.senderLongitude = senderLongitude;
            this.senderAccuracy = senderAccuracy;
            this.senderLocationUpdatedAt = senderLocationUpdatedAt;
        }
    }

    private String requiredWifiPermission() {
        return Build.VERSION.SDK_INT >= 33
                ? Manifest.permission.NEARBY_WIFI_DEVICES
                : Manifest.permission.ACCESS_FINE_LOCATION;
    }

    private boolean hasWifiPermission() {
        return checkSelfPermission(requiredWifiPermission()) == PackageManager.PERMISSION_GRANTED;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == LOCATION_PERMISSION_REQUEST) {
            boolean fineGranted = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)
                    == PackageManager.PERMISSION_GRANTED;
            String purpose = pendingLocationPurpose;
            pendingLocationPurpose = null;
            if (!fineGranted) {
                if ("scan".equals(purpose)) {
                    nearbyNetworksView.setText("Precise location permission is required for Android Wi-Fi scan results.");
                } else {
                    locationView.setText("Precise location permission was denied; GPS sharing is off.");
                }
                return;
            }
            if ("scan".equals(purpose)) scanNearbyNetworks();
            else if ("location".equals(purpose)) startOneTimeLocation();
            return;
        }
        if (requestCode != WIFI_PERMISSION_REQUEST) return;
        if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            beginWifiRequest(ssidInput.getText().toString().trim(), passwordInput.getText().toString());
            passwordInput.setText("");
        } else {
            statusView.setText("Wi-Fi permission denied. You can still connect the whole phone in Wi-Fi settings.");
        }
    }

    private void beginWifiRequest(String ssid, String password) {
        try {
            WifiNetworkSpecifier.Builder specifier = new WifiNetworkSpecifier.Builder().setSsid(ssid);
            if (!password.isEmpty()) specifier.setWpa2Passphrase(password);

            NetworkRequest request = new NetworkRequest.Builder()
                    .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                    .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    .setNetworkSpecifier(specifier.build())
                    .build();

            networkCallback = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(Network network) {
                    runOnUiThread(() -> {
                        boolean bound = connectivityManager.bindProcessToNetwork(network);
                        updateNetworkStatus(ssid, network, bound);
                        requestPending = false;
                        connectButton.setEnabled(true);
                        disconnectButton.setEnabled(bound);
                        if (!bound) statusView.setTextColor(0xFFFFA18F);
                    });
                }

                @Override
                public void onCapabilitiesChanged(Network network, NetworkCapabilities capabilities) {
                    runOnUiThread(() -> updateNetworkStatus(
                            ssid,
                            network,
                            connectivityManager.getBoundNetworkForProcess() == network));
                }

                @Override
                public void onUnavailable() {
                    runOnUiThread(() -> {
                        requestPending = false;
                        connectButton.setEnabled(true);
                        disconnectButton.setEnabled(false);
                        statusView.setText("Wi-Fi request was cancelled or the network was unavailable.");
                        statusView.setTextColor(0xFFFFA18F);
                        networkCallback = null;
                    });
                }

                @Override
                public void onLost(Network network) {
                    runOnUiThread(() -> {
                        if (connectivityManager.getBoundNetworkForProcess() == network) {
                            connectivityManager.bindProcessToNetwork(null);
                        }
                        requestPending = false;
                        connectButton.setEnabled(true);
                        disconnectButton.setEnabled(false);
                        statusView.setText("Wi-Fi connection ended.");
                        statusView.setTextColor(MUTED);
                        networkCallback = null;
                    });
                }
            };
            requestPending = true;
            connectButton.setEnabled(false);
            statusView.setText("Waiting for Android's network approval…");
            statusView.setTextColor(0xFF86CFFF);
            connectivityManager.requestNetwork(request, networkCallback, 60_000);
        } catch (IllegalArgumentException exception) {
            statusView.setText("Invalid Wi-Fi details. Use a valid SSID and WPA2 password.");
            statusView.setTextColor(0xFFFFA18F);
            requestPending = false;
            connectButton.setEnabled(true);
        } catch (SecurityException exception) {
            statusView.setText("Android denied Wi-Fi access. Check app permissions or use Wi-Fi settings.");
            statusView.setTextColor(0xFFFFA18F);
            requestPending = false;
            connectButton.setEnabled(true);
        }
    }

    private void openSystemWifiSettings() {
        try {
            startActivity(new Intent(Settings.Panel.ACTION_WIFI));
        } catch (RuntimeException exception) {
            startActivity(new Intent(Settings.ACTION_WIFI_SETTINGS));
        }
    }

    private void disconnectAppNetwork() {
        ConnectivityManager.NetworkCallback callback = networkCallback;
        networkCallback = null;
        if (callback != null) connectivityManager.unregisterNetworkCallback(callback);
        connectivityManager.bindProcessToNetwork(null);
        requestPending = false;
        connectButton.setEnabled(true);
        disconnectButton.setEnabled(false);
        statusView.setText("WorldNet is no longer using the requested Wi-Fi network.");
        statusView.setTextColor(MUTED);
    }

    private void updateNetworkStatus(String ssid, Network network, boolean bound) {
        NetworkCapabilities capabilities = connectivityManager.getNetworkCapabilities(network);
        boolean internetVerified = capabilities != null
                && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        statusView.setText(bound
                ? "Connected to " + ssid + " for this app. "
                + (internetVerified ? "Internet access is verified." : "Internet access is not verified.")
                : "Wi-Fi is available, but this app could not select it.");
        statusView.setTextColor(bound
                ? (internetVerified ? 0xFF79DDB7 : 0xFF86CFFF)
                : 0xFFFFA18F);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (infrastructureView != null) updateInfrastructureStatus();
        if (statusView == null || requestPending || isShareMode()) return;
        Network activeNetwork = connectivityManager.getActiveNetwork();
        NetworkCapabilities capabilities = activeNetwork == null
                ? null
                : connectivityManager.getNetworkCapabilities(activeNetwork);
        if (capabilities != null && capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
            boolean internetVerified = capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
            statusView.setText("Phone Wi-Fi is connected. "
                    + (internetVerified ? "Internet access is verified." : "Internet access is not verified."));
            statusView.setTextColor(internetVerified ? 0xFF79DDB7 : 0xFF86CFFF);
        }
    }

    @Override
    protected void onDestroy() {
        mainHandler.removeCallbacks(trafficStatsUpdater);
        if (locationListener != null) locationManager.removeUpdates(locationListener);
        if (networkCallback != null) {
            connectivityManager.bindProcessToNetwork(null);
            connectivityManager.unregisterNetworkCallback(networkCallback);
            networkCallback = null;
        }
        super.onDestroy();
    }
}
