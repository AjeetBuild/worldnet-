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
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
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
import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;

import java.util.HashMap;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final int WIFI_PERMISSION_REQUEST = 41;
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
    private boolean requestPending;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        connectivityManager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        setContentView(createContent());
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
        } else {
            connectButton = button("Scan hotspot QR code");
            connectButton.setOnClickListener(view -> startQrScan());
            LinearLayout.LayoutParams scanParams = matchWrap();
            scanParams.topMargin = dp(19);
            card.addView(connectButton, scanParams);

            Button manualConnect = button("Connect using entered details");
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
        }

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

        String security = password.isEmpty() ? "nopass" : "WPA";
        String payload = "WIFI:T:" + security + ";S:" + escapeWifiField(ssid)
                + (password.isEmpty() ? "" : ";P:" + escapeWifiField(password)) + ";;";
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
            setStatus("QR ready. The hotspot must be on; share this code only with someone you trust.", 0xFF79DDB7);
        } catch (WriterException exception) {
            setStatus("Could not create the hotspot QR code.", 0xFFFFA18F);
        }
    }

    private String escapeWifiField(String value) {
        return value.replace("\\", "\\\\")
                .replace(";", "\\;")
                .replace(",", "\\,")
                .replace(":", "\\:")
                .replace("\"", "\\\"");
    }

    private void startQrScan() {
        new IntentIntegrator(this)
                .setDesiredBarcodeFormats(IntentIntegrator.QR_CODE)
                .setPrompt("Scan the QR code shown by the hotspot owner")
                .setBeepEnabled(false)
                .setOrientationLocked(false)
                .initiateScan();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        IntentResult result = IntentIntegrator.parseActivityResult(requestCode, resultCode, data);
        if (result != null) {
            if (result.getContents() == null) {
                setStatus("QR scan cancelled.", MUTED);
            } else {
                WifiQrData wifi = parseWifiQr(result.getContents());
                if (wifi == null) {
                    setStatus("This is not a supported Wi-Fi QR code.", 0xFFFFA18F);
                } else {
                    ssidInput.setText(wifi.ssid);
                    passwordInput.setText(wifi.password);
                    if (!"WPA".equalsIgnoreCase(wifi.security) && !"WPA2".equalsIgnoreCase(wifi.security)
                            && !"nopass".equalsIgnoreCase(wifi.security)) {
                        setStatus("This QR uses an unsupported Wi-Fi security type. Use WPA2 or an open network.",
                                0xFFFFA18F);
                    } else {
                        requestWifiNetwork();
                    }
                }
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private WifiQrData parseWifiQr(String raw) {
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
        return new WifiQrData(ssid, fields.get("P") == null ? "" : fields.get("P"), security);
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

    private static final class WifiQrData {
        final String ssid;
        final String password;
        final String security;

        WifiQrData(String ssid, String password, String security) {
            this.ssid = ssid;
            this.password = password;
            this.security = security;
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
        if (networkCallback != null) {
            connectivityManager.bindProcessToNetwork(null);
            connectivityManager.unregisterNetworkCallback(networkCallback);
            networkCallback = null;
        }
        super.onDestroy();
    }
}
