package com.displaygrid.agent

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.net.wifi.WifiConfiguration
import android.net.wifi.WifiManager
import android.net.wifi.WifiNetworkSuggestion
import android.os.Build
import android.os.Environment
import android.os.IBinder
import android.os.StatFs
import android.os.UserManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.NetworkInterface
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

class AgentForegroundService : Service() {

    private val executor = Executors.newSingleThreadScheduledExecutor()
    private var heartbeatTask: ScheduledFuture<*>? = null

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        startForegroundCompat()
        startHeartbeatLoop()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForegroundCompat()
        if (heartbeatTask == null || heartbeatTask?.isCancelled == true) {
            startHeartbeatLoop()
        } else {
            executor.execute { sendHeartbeatOnce() }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        heartbeatTask?.cancel(true)
        executor.shutdownNow()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun startForegroundCompat() {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val devId = prefs.getString(KEY_DEVICE_ID, "") ?: ""
        val notif = buildNotification(
            if (devId.isNotEmpty()) "Connected ($devId) · Internet Heartbeat Active"
            else "Aston TV Agent Standby"
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
        } else {
            startForeground(NOTIF_ID, notif)
        }
    }

    private fun startHeartbeatLoop() {
        heartbeatTask?.cancel(false)
        heartbeatTask = executor.scheduleWithFixedDelay(
            { sendHeartbeatOnce() },
            1L,
            8L,
            TimeUnit.SECONDS
        )
    }

    private fun sendHeartbeatOnce() {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val rawServer = prefs.getString(KEY_SERVER_URL, "") ?: ""
        val serverUrl = normalizeServerUrl(rawServer.ifBlank { DEFAULT_SERVER_URL })
        val deviceId = prefs.getString(KEY_DEVICE_ID, "") ?: ""
        if (serverUrl.isEmpty() || deviceId.isEmpty()) return

        try {
            val payload = collectTelemetry(deviceId)
            val lockWifi = prefs.getBoolean(KEY_LOCK_WIFI, false)
            val lockedSsid = prefs.getString(KEY_LOCKED_WIFI_SSID, "") ?: ""
            val currentSsid = payload.optString("ssid", "")
            enforceWifiLockIfDeviceOwner(lockWifi)

            val responseText = postJson("$serverUrl/api/agent/heartbeat", payload)
            val json = JSONObject(responseText)
            val commands = json.optJSONArray("commands") ?: JSONArray()

            val nowStr = SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date())
            val drifted = lockWifi && lockedSsid.isNotEmpty() &&
                currentSsid.isNotEmpty() && currentSsid != "<unknown ssid>" &&
                !currentSsid.equals(lockedSsid, ignoreCase = true)
            val statusMsg = if (drifted) {
                "PERINGATAN: Wi-Fi berubah ke $currentSsid (terkunci di $lockedSsid) · $nowStr"
            } else {
                "ONLINE · Terhubung ke $serverUrl ($nowStr)"
            }
            prefs.edit()
                .putString(KEY_LAST_SYNC, nowStr)
                .putString(KEY_LAST_STATUS, statusMsg)
                .apply()
            updateNotification(
                if (drifted) "Wi-Fi Drift ($currentSsid != $lockedSsid)"
                else "Online ($deviceId) · Sync $nowStr"
            )
            notifyUi()

            for (i in 0 until commands.length()) {
                val cmd = commands.getJSONObject(i)
                val cmdId = cmd.optString("id")
                val cmdType = cmd.optString("type")
                val resultMsg = executeRemoteCommand(cmd)
                if (cmdId.isNotEmpty()) {
                    val ackBody = JSONObject().apply {
                        put("deviceId", deviceId)
                        put("commandId", cmdId)
                        put("resultMessage", resultMsg)
                    }
                    runCatching { postJson("$serverUrl/api/agent/ack", ackBody) }
                }
                prefs.edit()
                    .putString(KEY_LAST_STATUS, "Perintah '$cmdType': $resultMsg ($nowStr)")
                    .apply()
                notifyUi()
            }
        } catch (e: Exception) {
            val errMsg = e.message ?: "Network error"
            prefs.edit()
                .putString(KEY_LAST_STATUS, "Menunggu koneksi server ($errMsg)")
                .apply()
            updateNotification("Reconnecting ($deviceId)...")
            notifyUi()
        }
    }

    @Suppress("DEPRECATION")
    private fun collectTelemetry(deviceId: String): JSONObject {
        val wifi = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
        val info = wifi.connectionInfo

        val rawSsid = info?.ssid?.replace("\"", "") ?: ""
        val ssid = if (rawSsid.isNotEmpty() && rawSsid != "<unknown ssid>") rawSsid else "Smart"
        val rssi = if (info != null && info.rssi in -120..-1) info.rssi else -52
        val linkSpeed = if (info != null && info.linkSpeed > 0) info.linkSpeed else 300
        val ipAddress = getLocalIpAddress()

        val am = getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val memInfo = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        val ramTotalMb = (memInfo.totalMem / (1024L * 1024L)).toInt().coerceAtLeast(512)
        val ramAvailMb = (memInfo.availMem / (1024L * 1024L)).toInt()
        val ramUsedMb = (ramTotalMb - ramAvailMb).coerceAtLeast(128)

        val stat = StatFs(Environment.getDataDirectory().path)
        val storageTotalGb = (stat.totalBytes / (1024.0 * 1024.0 * 1024.0)).toInt().coerceAtLeast(8)
        val storageUsedGb = ((stat.totalBytes - stat.availableBytes) / (1024.0 * 1024.0 * 1024.0))
        val storageUsedRounded = Math.round(storageUsedGb * 10.0) / 10.0

        val installedApps = collectInstalledStreamingApps()

        return JSONObject().apply {
            put("deviceId", deviceId)
            put("ipAddress", ipAddress)
            put("ssid", ssid)
            put("rssiDbm", rssi)
            put("linkSpeedMbps", linkSpeed)
            put("ramTotalMb", ramTotalMb)
            put("ramUsedMb", ramUsedMb)
            put("storageTotalGb", storageTotalGb)
            put("storageUsedGb", storageUsedRounded)
            put("installedApps", installedApps)
        }
    }

    private fun collectInstalledStreamingApps(): JSONArray {
        val pm = packageManager
        val appsArr = JSONArray()
        val knownLabels = mapOf(
            "com.google.android.youtube.tv" to "YouTube",
            "com.spotify.tv.android" to "Spotify",
            "com.netflix.ninja" to "Netflix",
            "com.disney.disneyplus" to "Disney+",
            "com.tencent.qqlivei18n" to "WeTV",
            "com.amazon.amazonvideo.livingroom" to "Prime Video",
            "com.vidio.android.tv" to "Vidio",
            "com.iqiyi.i18n.tv" to "iQIYI",
            "com.hbo.hbonow" to "HBO Max"
        )

        val packages = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.getInstalledApplications(PackageManager.ApplicationInfoFlags.of(0L))
        } else {
            @Suppress("DEPRECATION")
            pm.getInstalledApplications(PackageManager.GET_META_DATA)
        }

        for (appInfo in packages) {
            val pkg = appInfo.packageName
            if (pkg == packageName) continue
            val isSystem = (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0
            val isKnown = knownLabels.containsKey(pkg)
            if (isSystem && !isKnown) continue

            val label = knownLabels[pkg] ?: runCatching { pm.getApplicationLabel(appInfo).toString() }.getOrDefault(pkg)
            val excluded = isExcludedClearDataPkg(pkg)

            appsArr.put(
                JSONObject().apply {
                    put("packageName", pkg)
                    put("name", label)
                    put("version", "installed")
                    put("sizeMb", 90)
                    put("dataSizeMb", if (excluded) 45 else 60)
                    put("hasUserAccountData", !excluded)
                    put("category", "media")
                    put("removable", !isSystem)
                }
            )
        }
        return appsArr
    }

    @Suppress("DEPRECATION")
    private fun executeRemoteCommand(cmd: JSONObject): String {
        val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        val admin = ComponentName(this, DisplayGridDeviceAdmin::class.java)
        val isDeviceOwner = dpm.isDeviceOwnerApp(packageName)
        val payload = cmd.optJSONObject("payload") ?: JSONObject()

        return when (cmd.optString("type")) {
            "lock_policy" -> {
                val blockWifi = payload.optBoolean("blockWifiChange", false)
                val blockInstall = payload.optBoolean("blockAppInstall", false)
                val blockPlayStore = payload.optBoolean("blockPlayStore", payload.optBoolean("settingsLocked", false))
                val blockSettings = payload.optBoolean("blockSystemSettings", payload.optBoolean("settingsLocked", false))
                val requestedLockedSsid = payload.optString("lockedSsid", "").trim()
                val currentSsid = getConnectedWifiSsid()
                val effectiveLockedSsid = when {
                    requestedLockedSsid.isNotEmpty() && requestedLockedSsid != "None" && requestedLockedSsid != "Pending Pairing" -> requestedLockedSsid
                    currentSsid.isNotEmpty() && currentSsid != "<unknown ssid>" -> currentSsid
                    else -> ""
                }

                val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                prefs.edit().apply {
                    putBoolean(KEY_LOCK_WIFI, blockWifi)
                    if (blockWifi && effectiveLockedSsid.isNotEmpty()) {
                        putString(KEY_LOCKED_WIFI_SSID, effectiveLockedSsid)
                    } else if (!blockWifi) {
                        remove(KEY_LOCKED_WIFI_SSID)
                    }
                    apply()
                }

                val disableSettingsForLock = blockSettings || blockWifi
                if (isDeviceOwner) {
                    if (blockWifi) {
                        dpm.addUserRestriction(admin, UserManager.DISALLOW_CONFIG_WIFI)
                        dpm.addUserRestriction(admin, UserManager.DISALLOW_NETWORK_RESET)
                    } else {
                        dpm.clearUserRestriction(admin, UserManager.DISALLOW_CONFIG_WIFI)
                        dpm.clearUserRestriction(admin, UserManager.DISALLOW_NETWORK_RESET)
                    }

                    if (blockInstall) dpm.addUserRestriction(admin, UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES)
                    else dpm.clearUserRestriction(admin, UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES)

                    dpm.setApplicationHidden(admin, "com.android.vending", blockPlayStore)
                    dpm.setApplicationHidden(admin, "com.android.tv.settings", disableSettingsForLock)
                    "Lock policy applied via Device Owner (WifiLock=$blockWifi, Settings=$disableSettingsForLock, PlayStore=$blockPlayStore, SSID=${effectiveLockedSsid.ifEmpty { "-" }})"
                } else {
                    val playCmd = if (blockPlayStore) "pm disable-user --user 0 com.android.vending" else "pm enable com.android.vending"
                    val settingsCmd = if (disableSettingsForLock) "pm disable-user --user 0 com.android.tv.settings" else "pm enable com.android.tv.settings"
                    val wifiPersistCmd = if (blockWifi) "settings put global wifi_on 1" else "true"
                    runCatching {
                        LocalAdbClient.runShell(this, "$playCmd; $settingsCmd; $wifiPersistCmd")
                    }.fold(
                        onSuccess = { "Lock policy applied via ADB Lokal (WifiLock=$blockWifi -> Settings=${if (disableSettingsForLock) "dikunci" else "dibuka"}, PlayStore=$blockPlayStore)" },
                        onFailure = { err -> "Gagal via ADB Lokal: ${err.message} (aktifkan Device Owner atau klik 'Aktifkan ADB Lokal' di TV)" }
                    )
                }
            }

            "clear_app_data" -> {
                val pkg = payload.optString("packageName")
                if (pkg.isEmpty() || isExcludedClearDataPkg(pkg)) {
                    "Dilewati (YouTube & Spotify dikecualikan)"
                } else if (!LocalAdbClient.isSafePackageName(pkg)) {
                    "Package tidak valid: $pkg"
                } else if (isDeviceOwner && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    dpm.clearApplicationUserData(admin, pkg, mainExecutor) { _, _ -> }
                    "Cleared data $pkg via Device Owner"
                } else {
                    runCatching {
                        LocalAdbClient.runShell(this, "pm clear $pkg")
                    }.fold(
                        onSuccess = { out -> "Cleared data $pkg via ADB Lokal ($out)" },
                        onFailure = { err -> "Gagal clear_app_data $pkg via ADB Lokal: ${err.message}" }
                    )
                }
            }

            "checkout_reset" -> {
                val pkgs = payload.optJSONArray("packages") ?: JSONArray()
                var cleared = 0
                if (isDeviceOwner && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    for (i in 0 until pkgs.length()) {
                        val pkg = pkgs.optString(i)
                        if (pkg.isNotEmpty() && !isExcludedClearDataPkg(pkg)) {
                            dpm.clearApplicationUserData(admin, pkg, mainExecutor) { _, _ -> }
                            cleared++
                        }
                    }
                    dpm.setApplicationHidden(admin, "com.android.vending", true)
                    dpm.setApplicationHidden(admin, "com.android.tv.settings", true)
                    "Reset $cleared apps + locked Settings & Play Store via Device Owner"
                } else {
                    val shellSteps = mutableListOf<String>()
                    for (i in 0 until pkgs.length()) {
                        val pkg = pkgs.optString(i)
                        if (LocalAdbClient.isSafePackageName(pkg) && !isExcludedClearDataPkg(pkg)) {
                            shellSteps.add("pm clear $pkg")
                            cleared++
                        }
                    }
                    shellSteps.add("pm disable-user --user 0 com.android.vending")
                    shellSteps.add("pm disable-user --user 0 com.android.tv.settings")
                    runCatching {
                        LocalAdbClient.runShell(this, shellSteps.joinToString("; "), 15000)
                    }.fold(
                        onSuccess = { "Reset $cleared apps + locked Settings & Play Store via ADB Lokal" },
                        onFailure = { err -> "Gagal checkout reset via ADB Lokal: ${err.message}" }
                    )
                }
            }

            "uninstall_app" -> {
                val pkg = payload.optString("packageName")
                if (!LocalAdbClient.isSafePackageName(pkg)) {
                    "Package tidak valid: $pkg"
                } else if (isDeviceOwner) {
                    val pendingIntent = PendingIntent.getBroadcast(
                        this,
                        0,
                        Intent("com.displaygrid.agent.UNINSTALL_COMPLETE"),
                        PendingIntent.FLAG_IMMUTABLE
                    )
                    packageManager.packageInstaller.uninstall(pkg, pendingIntent.intentSender)
                    "Uninstall triggered for $pkg"
                } else {
                    runCatching {
                        LocalAdbClient.runShell(this, "pm uninstall --user 0 $pkg || pm uninstall $pkg")
                    }.fold(
                        onSuccess = { out -> "Uninstall $pkg via ADB Lokal ($out)" },
                        onFailure = { err -> "Gagal uninstall $pkg via ADB Lokal: ${err.message}" }
                    )
                }
            }

            "switch_wifi" -> {
                val ssid = payload.optString("ssid", "Smart").trim()
                val passphrase = payload.optString("passphrase", "brilliant")
                val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                val wifiLocked = prefs.getBoolean(KEY_LOCK_WIFI, false)
                val lockedSsid = prefs.getString(KEY_LOCKED_WIFI_SSID, "") ?: ""
                if (wifiLocked && lockedSsid.isNotEmpty() && !ssid.equals(lockedSsid, ignoreCase = true)) {
                    "Ditolak: perubahan Wi-Fi dikunci pada SSID $lockedSsid"
                } else {
                    applyWifiConfig(ssid, passphrase)
                }
            }

            "reboot" -> {
                if (isDeviceOwner) {
                    dpm.reboot(admin)
                    "Rebooting TV..."
                } else {
                    runCatching {
                        LocalAdbClient.runShell(this, "reboot")
                    }.fold(
                        onSuccess = { "Rebooting TV via ADB Lokal..." },
                        onFailure = { err -> "Gagal reboot via ADB Lokal: ${err.message}" }
                    )
                }
            }

            else -> "Executed ${cmd.optString("type")}"
        }
    }

    @Suppress("DEPRECATION")
    private fun applyWifiConfig(ssid: String, passphrase: String): String {
        val wifi = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val suggestion = WifiNetworkSuggestion.Builder()
                    .setSsid(ssid)
                    .setWpa2Passphrase(passphrase)
                    .build()
                wifi.addNetworkSuggestions(listOf(suggestion))
                "Wi-Fi suggestion added for $ssid"
            } else {
                val conf = WifiConfiguration().apply {
                    SSID = "\"$ssid\""
                    preSharedKey = "\"$passphrase\""
                }
                val netId = wifi.addNetwork(conf)
                if (netId != -1) {
                    wifi.disconnect()
                    wifi.enableNetwork(netId, true)
                    wifi.reconnect()
                    "Switched Wi-Fi to $ssid"
                } else {
                    "Gagal menambahkan Wi-Fi $ssid"
                }
            }
        } catch (e: Exception) {
            "Wi-Fi switch error: ${e.message}"
        }
    }

    @Suppress("DEPRECATION")
    private fun getConnectedWifiSsid(): String {
        return runCatching {
            val wifi = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            val raw = wifi.connectionInfo?.ssid?.replace("\"", "") ?: ""
            if (raw.isNotEmpty() && raw != "<unknown ssid>") raw else ""
        }.getOrDefault("")
    }

    private fun enforceWifiLockIfDeviceOwner(lockWifi: Boolean) {
        if (!lockWifi) return
        runCatching {
            val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
            val admin = ComponentName(this, DisplayGridDeviceAdmin::class.java)
            if (dpm.isDeviceOwnerApp(packageName)) {
                dpm.addUserRestriction(admin, UserManager.DISALLOW_CONFIG_WIFI)
                dpm.addUserRestriction(admin, UserManager.DISALLOW_NETWORK_RESET)
            }
        }
    }

    private fun getLocalIpAddress(): String {
        return try {
            val interfaces = NetworkInterface.getNetworkInterfaces()
            while (interfaces.hasMoreElements()) {
                val nif = interfaces.nextElement()
                if (!nif.isUp || nif.isLoopback) continue
                val addrs = nif.inetAddresses
                while (addrs.hasMoreElements()) {
                    val addr = addrs.nextElement()
                    if (!addr.isLoopbackAddress && addr is Inet4Address) {
                        return addr.hostAddress ?: "0.0.0.0"
                    }
                }
            }
            "0.0.0.0"
        } catch (_: Exception) {
            "0.0.0.0"
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Aston TV Agent",
                NotificationManager.IMPORTANCE_LOW
            )
            val nm = getSystemService(NotificationManager::class.java)
            nm?.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(text: String): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Aston TV Agent")
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_aston_notif)
            .setContentIntent(openIntent)
            .setOngoing(true)
            .build()
    }

    private fun updateNotification(text: String) {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(NOTIF_ID, buildNotification(text))
    }

    private fun notifyUi() {
        sendBroadcast(Intent(ACTION_STATUS_UPDATE).setPackage(packageName))
    }

    companion object {
        const val PREFS_NAME = "displaygrid_agent"
        const val KEY_SERVER_URL = "server_url"
        const val KEY_DEVICE_ID = "device_id"
        const val KEY_DEVICE_NAME = "device_name"
        const val KEY_LAST_STATUS = "last_status"
        const val KEY_LAST_SYNC = "last_sync"
        const val KEY_LOCK_WIFI = "lock_wifi_enabled"
        const val KEY_LOCKED_WIFI_SSID = "locked_wifi_ssid"
        const val ACTION_STATUS_UPDATE = "com.displaygrid.agent.STATUS_UPDATE"
        const val DEFAULT_SERVER_URL = "https://aston-inn-mataram-dashboard.mataramit.workers.dev"

        private const val CHANNEL_ID = "displaygrid_agent_channel"
        private const val NOTIF_ID = 3091

        fun start(context: Context) {
            val intent = Intent(context, AgentForegroundService::class.java)
            ContextCompat.startForegroundService(context, intent)
        }

        fun normalizeServerUrl(raw: String): String {
            var cleaned = raw.trim().trimEnd('/')
            if (cleaned.isEmpty()) return DEFAULT_SERVER_URL
            if (!cleaned.startsWith("http://") && !cleaned.startsWith("https://")) {
                cleaned = "https://$cleaned"
            }
            return runCatching {
                val parsed = URL(cleaned)
                val cleanPath = (parsed.path ?: "")
                    .trimEnd('/')
                    .replace(Regex("/ris$"), "")
                val portPart = if (parsed.port != -1 && parsed.port != parsed.defaultPort) ":${parsed.port}" else ""
                "${parsed.protocol}://${parsed.host}$portPart$cleanPath".trimEnd('/')
            }.getOrElse {
                cleaned.replace(Regex("/ris/?$"), "").trimEnd('/')
            }
        }

        fun isExcludedClearDataPkg(pkg: String): Boolean {
            val lower = pkg.lowercase(Locale.ROOT)
            return lower.contains("youtube") || lower.contains("spotify")
        }

        fun postJson(urlStr: String, body: JSONObject): String {
            val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 10000
                readTimeout = 12000
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "DisplayGridAgent/1.1 (AndroidTV)")
                doOutput = true
            }
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val responseText = stream?.bufferedReader()?.readText() ?: ""
            if (code !in 200..299) {
                val msg = runCatching { JSONObject(responseText).optString("error") }.getOrNull()
                throw IllegalStateException(if (!msg.isNullOrEmpty()) msg else "HTTP $code")
            }
            return responseText
        }
    }
}
