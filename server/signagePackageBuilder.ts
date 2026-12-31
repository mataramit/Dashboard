/**
 * Cross-runtime (Node.js + Cloudflare Workers) Signage App Package Builder.
 * Generates:
 * 1) LG Smart TV (webOS) App package ZIP (appinfo.json, fullscreen index.html, icons, install guide)
 * 2) Android TV / Google TV Kiosk APK Builder project ZIP (Kotlin WebView kiosk, keep-screen-on, boot auto-start, build-apk.bat)
 * 3) Per-screen fullscreen Web App Manifest (manifest.webmanifest)
 */

export interface SignageScreenPackageTarget {
  id: string;
  slug: string;
  screenName: string;
  propertyName?: string;
  location?: string;
  orientation?: 'landscape' | 'portrait';
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const textEncoder = new TextEncoder();

function buildStoreZip(
  entries: Array<{ name: string; data: Uint8Array }>
): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = textEncoder.encode(entry.name.replace(/\\/g, '/'));
    const data = entry.data;
    const crc = crc32(data);

    const local = new Uint8Array(30);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE (no compression needed, zero node:zlib dep)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);

    localParts.push(local, nameBytes, data);

    const central = new Uint8Array(46);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);

    centralParts.push(central, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + end.length;
  const out = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(end, cursor);
  return out;
}

// Minimal valid 1x1 Navy PNG (#0B1B36) scaled via webOS/manifest if no custom icon replaced
const NAVY_ICON_PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53, 0xde, 0x00, 0x00, 0x00,
  0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0x60, 0x60, 0x68, 0x00,
  0x00, 0x00, 0x26, 0x00, 0x12, 0x8d, 0x0a, 0xf2, 0x22, 0x00, 0x00, 0x00,
  0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

function safePackageSegment(slug: string): string {
  return (
    slug
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 28) || 'screen'
  );
}

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeSignageBaseUrl(raw?: string): string {
  const clean = (raw || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(clean)) return clean;
  return 'https://astonim.my.id';
}

export function buildSignageManifestJson(
  screen: SignageScreenPackageTarget,
  baseUrl?: string
): Record<string, unknown> {
  const origin = normalizeSignageBaseUrl(baseUrl);
  return {
    name: `${screen.screenName} — Aston Inn Signage`,
    short_name: screen.screenName.slice(0, 18),
    description: `Layar Digital Signage fullscreen untuk ${screen.screenName}`,
    start_url: `${origin}/tv/${encodeURIComponent(screen.slug)}`,
    scope: `${origin}/tv/`,
    display: 'fullscreen',
    orientation: screen.orientation === 'portrait' ? 'portrait' : 'landscape',
    background_color: '#071122',
    theme_color: '#0B1B36',
  };
}

export function buildLgWebOsPackageZip(
  screen: SignageScreenPackageTarget,
  baseUrl?: string
): { filename: string; bytes: Uint8Array } {
  const origin = normalizeSignageBaseUrl(baseUrl);
  const seg = safePackageSegment(screen.slug);
  const appId = `com.astoninn.signage.${seg}`;
  const tvUrl = `${origin}/tv/${encodeURIComponent(screen.slug)}`;
  const title = `Aston Signage - ${screen.screenName}`.slice(0, 60);

  const appInfo = JSON.stringify(
    {
      id: appId,
      version: '1.0.0',
      vendor: 'Aston Inn Mataram',
      type: 'web',
      main: 'index.html',
      title,
      icon: 'icon.png',
      largeIcon: 'largeIcon.png',
      bgColor: '#071122',
      resolution: screen.orientation === 'portrait' ? '1080x1920' : '1920x1080',
      disableBackHistoryAPI: true,
      requiredPermissions: ['network.operation'],
    },
    null,
    2
  );

  const indexHtml = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
  <title>${escapeHtml(title)}</title>
  <style>
    html, body {
      margin: 0; padding: 0; width: 100%; height: 100%;
      overflow: hidden; background: #071122; color: #f8fafc;
      font-family: system-ui, -apple-system, sans-serif;
    }
    iframe {
      position: fixed; inset: 0; width: 100%; height: 100%;
      border: 0; background: #071122;
    }
    #fallback {
      position: fixed; inset: 0; display: flex; flex-direction: column;
      align-items: center; justify-content: center; text-align: center;
      background: #071122; z-index: 10; padding: 24px;
    }
    .gold { color: #E7C675; letter-spacing: 2px; font-size: 14px; font-weight: 700; text-transform: uppercase; }
    h1 { font-size: 28px; margin: 10px 0 8px; }
    p { font-size: 15px; color: #94a3b8; margin: 0; }
  </style>
</head>
<body>
  <div id="fallback">
    <div class="gold">Aston Inn Mataram</div>
    <h1>${escapeHtml(screen.screenName)}</h1>
    <p>Menghubungkan ke layar Signage fullscreen...</p>
  </div>
  <iframe id="player" src="${escapeHtml(tvUrl)}" allow="autoplay; fullscreen" allowfullscreen></iframe>
  <script>
    (function () {
      var targetUrl = ${JSON.stringify(tvUrl)};
      var frame = document.getElementById('player');
      var fallback = document.getElementById('fallback');
      function hideFallback() {
        fallback.style.display = 'none';
      }
      frame.addEventListener('load', function () {
        setTimeout(hideFallback, 400);
      });
      // Redirect directly after short check if iframe blocked by TV browser policy
      setTimeout(function () {
        try {
          window.location.replace(targetUrl);
        } catch (e) {
          window.location.href = targetUrl;
        }
      }, 2200);
    })();
  </script>
</body>
</html>
`;

  const readme = [
    `==========================================================`,
    `  ASTON INN MATARAM — PAKET LG SMART TV (webOS)`,
    `  Screen  : ${screen.screenName}`,
    `  Slug    : ${screen.slug}`,
    `  App ID  : ${appId}`,
    `  URL TV  : ${tvUrl}`,
    `==========================================================`,
    ``,
    `Catatan: LG Smart TV memakai sistem webOS (format .ipk, BUKAN .apk Android).`,
    ``,
    `LANGKAH INSTALL DI LG SMART TV:`,
    `1. Di LG Smart TV, buka LG Content Store -> install aplikasi "Developer Mode".`,
    `2. Login akun LG Developer (gratis), aktifkan "Dev Mode Status" & "Key Server", catat IP TV & Passphrase.`,
    `3. Di PC Windows, install LG webOS CLI (Node.js):`,
    `     npm install -g @webos-tools/cli`,
    `4. Daftarkan TV:`,
    `     ares-setup-device`,
    `     ares-novacom --device <NAMA_TV> --getkey`,
    `5. Extract file ZIP ini ke satu folder, lalu jalankan CMD di folder ini:`,
    `     ares-package .`,
    `     ares-install --device <NAMA_TV> ${appId}_1.0.0_all.ipk`,
    `     ares-launch --device <NAMA_TV> ${appId}`,
    ``,
    `Tips: Ganti icon.png (80x80) dan largeIcon.png (130x130) dengan logo Aston jika diinginkan.`,
    `Setelah terinstall, buka ikon aplikasi langsung dari Home LG TV (tanpa perlu buka browser).`,
  ].join('\r\n');

  const bytes = buildStoreZip([
    { name: 'appinfo.json', data: textEncoder.encode(appInfo) },
    { name: 'index.html', data: textEncoder.encode(indexHtml) },
    { name: 'icon.png', data: NAVY_ICON_PNG },
    { name: 'largeIcon.png', data: NAVY_ICON_PNG },
    { name: 'README-LG-WEBOS.txt', data: textEncoder.encode(readme) },
  ]);

  return {
    filename: `signage-lg-webos-${seg}.zip`,
    bytes,
  };
}

export function buildAndroidKioskProjectZip(
  screen: SignageScreenPackageTarget,
  baseUrl?: string
): { filename: string; bytes: Uint8Array } {
  const origin = normalizeSignageBaseUrl(baseUrl);
  const seg = safePackageSegment(screen.slug);
  const appId = `com.astoninn.signage.${seg}`;
  const tvUrl = `${origin}/tv/${encodeURIComponent(screen.slug)}`;
  const appName = `Signage ${screen.screenName}`.slice(0, 48);
  const isPortrait = screen.orientation === 'portrait';

  const settingsGradle = `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "AstonSignage_${seg}"
include(":app")
`;

  const rootGradle = `plugins {
    id("com.android.application") version "8.7.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
`;

  const appGradle = `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.astoninn.signage"
    compileSdk = 35

    defaultConfig {
        applicationId = "${appId}"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        buildConfigField("String", "SIGNAGE_URL", "\\"${tvUrl}\\"")
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
}
`;

  const gradleProps = `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
`;

  const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />
    <uses-feature android:name="android.software.leanback" android:required="false" />
    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />

    <application
        android:allowBackup="false"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.AppCompat.NoActionBar"
        android:usesCleartextTraffic="false">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden|screenLayout"
            android:screenOrientation="${isPortrait ? 'portrait' : 'sensorLandscape'}"
            android:launchMode="singleTask">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />
            </intent-filter>
        </activity>

        <receiver
            android:name=".BootReceiver"
            android:enabled="true"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
            </intent-filter>
        </receiver>
    </application>
</manifest>
`;

  const stringsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${escapeXml(appName)}</string>
</resources>
`;

  const mainActivityKt = `package com.astoninn.signage

import android.annotation.SuppressLint
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private val retryHandler = Handler(Looper.getMainLooper())
    private val reloadRunnable = Runnable {
        if (::webView.isInitialized) {
            webView.loadUrl(BuildConfig.SIGNAGE_URL)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()

        webView = WebView(this).apply {
            setBackgroundColor(0xFF071122.toInt())
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    if (request?.isForMainFrame == true) {
                        retryHandler.removeCallbacks(reloadRunnable)
                        retryHandler.postDelayed(reloadRunnable, 6000)
                    }
                }
            }
        }
        setContentView(webView)
        webView.loadUrl(BuildConfig.SIGNAGE_URL)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onDestroy() {
        retryHandler.removeCallbacks(reloadRunnable)
        super.onDestroy()
    }

    private fun hideSystemBars() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let { controller ->
                controller.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                controller.systemBarsBehavior =
                    WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    or View.SYSTEM_UI_FLAG_FULLSCREEN
                    or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            )
        }
    }
}
`;

  const bootReceiverKt = `package com.astoninn.signage

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            val launch = Intent(context, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(launch)
        }
    }
}
`;

  const buildBat = [
    `@echo off`,
    `setlocal`,
    `title Build APK Signage - ${screen.screenName}`,
    `echo =====================================================`,
    `echo   Build APK Fullscreen Signage - Aston Inn Mataram`,
    `echo   Screen : ${screen.screenName}`,
    `echo   App ID : ${appId}`,
    `echo   URL    : ${tvUrl}`,
    `echo =====================================================`,
    `where gradle >nul 2>nul`,
    `if errorlevel 1 (`,
    `  echo [INFO] Gradle global tidak ditemukan.`,
    `  echo Buka folder ini langsung di Android Studio -> Build -> Build APK(s).`,
    `  pause`,
    `  exit /b 1`,
    `)`,
    `call gradle assembleDebug`,
    `echo.`,
    `echo Jika berhasil, file APK berada di:`,
    `echo   app\\build\\outputs\\apk\\debug\\app-debug.apk`,
    `pause`,
  ].join('\r\n');

  const readme = [
    `==========================================================`,
    `  ASTON INN MATARAM — PROJECT APK SIGNAGE ANDROID / GOOGLE TV`,
    `  Screen     : ${screen.screenName}`,
    `  Package ID : ${appId}`,
    `  URL TV     : ${tvUrl}`,
    `==========================================================`,
    ``,
    `Fitur APK ini:`,
    `- Langsung fullscreen tanpa address bar browser`,
    `- Layar tidak pernah sleep (FLAG_KEEP_SCREEN_ON)`,
    `- Autoplay video aktif`,
    `- Otomatis reconnect jika jaringan sempat putus`,
    `- Auto-start saat TV menyala kembali (BOOT_COMPLETED)`,
    `- Terpisah per screen (bisa install banyak screen berbeda)`,
    ``,
    `Cara Build menjadi file .apk:`,
    `1. Extract ZIP ini ke folder di PC Windows yang memiliki Android Studio.`,
    `2. Buka folder tersebut di Android Studio -> tunggu Gradle Sync selesai.`,
    `3. Klik menu Build -> Generate App Bundles or APKs -> Generate APKs.`,
    `   (Atau jalankan build-apk.bat jika Gradle CLI sudah terpasang).`,
    `4. Install file app-debug.apk ke Android TV / Google TV / STB menggunakan Flashdisk atau ADB.`,
  ].join('\r\n');

  const bytes = buildStoreZip([
    { name: 'settings.gradle.kts', data: textEncoder.encode(settingsGradle) },
    { name: 'build.gradle.kts', data: textEncoder.encode(rootGradle) },
    { name: 'gradle.properties', data: textEncoder.encode(gradleProps) },
    { name: 'app/build.gradle.kts', data: textEncoder.encode(appGradle) },
    { name: 'app/src/main/AndroidManifest.xml', data: textEncoder.encode(manifestXml) },
    { name: 'app/src/main/res/values/strings.xml', data: textEncoder.encode(stringsXml) },
    { name: 'app/src/main/java/com/astoninn/signage/MainActivity.kt', data: textEncoder.encode(mainActivityKt) },
    { name: 'app/src/main/java/com/astoninn/signage/BootReceiver.kt', data: textEncoder.encode(bootReceiverKt) },
    { name: 'build-apk.bat', data: textEncoder.encode(buildBat) },
    { name: 'README-ANDROID-APK.txt', data: textEncoder.encode(readme) },
  ]);

  return {
    filename: `signage-android-${seg}.zip`,
    bytes,
  };
}
