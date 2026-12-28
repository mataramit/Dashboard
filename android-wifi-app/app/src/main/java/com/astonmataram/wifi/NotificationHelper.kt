package com.astonmataram.wifi

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.webkit.CookieManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

object NotificationHelper {
    const val CHANNEL_ID = "aston_mataram_alerts"
    private const val CHANNEL_NAME = "Notifikasi Aston Inn Mataram"
    private const val CHANNEL_DESC = "Notifikasi Work Order, HK PA, MOD, FO, Meal, Sales, dan TV Alert"

    const val PREFS_NAME = "aston_apk_prefs"
    const val KEY_SERVER_URL = "server_url"
    const val KEY_NOTIF_ENABLED = "notifications_enabled"
    const val KEY_AUTH_TOKEN = "notif_auth_token"
    const val KEY_SEEN_IDS = "notif_seen_ids"
    const val KEY_INITIALIZED = "notif_initialized"

    const val EXTRA_TARGET_TAB = "aston_notif_target_tab"
    const val EXTRA_TARGET_SUBTAB = "aston_notif_target_subtab"

    private const val MAX_SEEN_IDS = 180
    private const val MAX_PER_POLL = 5

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val existing = manager.getNotificationChannel(CHANNEL_ID)
        if (existing != null) return

        val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        val audioAttr = AudioAttributes.Builder()
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .build()

        val channel = NotificationChannel(
            CHANNEL_ID,
            CHANNEL_NAME,
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = CHANNEL_DESC
            enableLights(true)
            lightColor = Color.parseColor("#D4A853")
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 220, 120, 220)
            lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
            setShowBadge(true)
            setSound(soundUri, audioAttr)
        }
        manager.createNotificationChannel(channel)
    }

    fun hasRuntimePostPermission(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    fun hasNotificationPermission(context: Context): Boolean {
        if (!hasRuntimePostPermission(context)) return false
        return try {
            NotificationManagerCompat.from(context).areNotificationsEnabled()
        } catch (_: Exception) {
            true
        }
    }

    fun isBatteryOptimizationIgnored(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
                pm.isIgnoringBatteryOptimizations(context.packageName)
            } catch (_: Exception) {
                true
            }
        } else {
            true
        }
    }

    fun isEnabled(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getBoolean(KEY_NOTIF_ENABLED, true)
    }

    fun setEnabled(context: Context, enabled: Boolean) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_NOTIF_ENABLED, enabled)
            .apply()
    }

    fun setAuthToken(context: Context, token: String?) {
        val clean = token?.trim().orEmpty()
        val editor = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
        if (clean.isEmpty()) {
            editor.remove(KEY_AUTH_TOKEN)
        } else {
            editor.putString(KEY_AUTH_TOKEN, clean)
        }
        editor.apply()
    }

    fun clearSessionState(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .remove(KEY_AUTH_TOKEN)
            .remove(KEY_SEEN_IDS)
            .putBoolean(KEY_INITIALIZED, false)
            .apply()
    }

    private fun readSeenIds(context: Context): LinkedHashSet<String> {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SEEN_IDS, null) ?: return LinkedHashSet()
        val result = LinkedHashSet<String>()
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val id = arr.optString(i, "").trim()
                if (id.isNotEmpty()) result.add(id)
            }
        } catch (_: Exception) {
        }
        return result
    }

    private fun writeSeenIds(context: Context, ids: LinkedHashSet<String>, initialized: Boolean) {
        val list = ids.toList()
        val trimmed = if (list.size > MAX_SEEN_IDS) {
            list.subList(list.size - MAX_SEEN_IDS, list.size)
        } else {
            list
        }
        val arr = JSONArray()
        for (id in trimmed) {
            arr.put(id)
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SEEN_IDS, arr.toString())
            .putBoolean(KEY_INITIALIZED, initialized)
            .apply()
    }

    fun markSeenIds(context: Context, ids: Collection<String>) {
        if (ids.isEmpty()) return
        val seen = readSeenIds(context)
        for (raw in ids) {
            val clean = raw.trim()
            if (clean.isNotEmpty()) seen.add(clean)
        }
        writeSeenIds(context, seen, true)
    }

    fun markSeenIdsFromJson(context: Context, idsJson: String) {
        try {
            val arr = JSONArray(idsJson)
            val list = ArrayList<String>(arr.length())
            for (i in 0 until arr.length()) {
                val id = arr.optString(i, "").trim()
                if (id.isNotEmpty()) list.add(id)
            }
            if (list.isNotEmpty()) {
                markSeenIds(context, list)
            } else {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putBoolean(KEY_INITIALIZED, true)
                    .apply()
            }
        } catch (_: Exception) {
        }
    }

    fun showNotification(
        context: Context,
        id: String,
        title: String,
        message: String,
        targetTab: String = "",
        targetSubTab: String = "",
        severity: String = "info"
    ): Boolean {
        if (!hasNotificationPermission(context)) return false
        ensureChannel(context)

        val cleanId = id.trim().ifBlank { "aston_${System.currentTimeMillis()}" }
        val cleanTitle = title.trim().ifBlank { "Aston Inn Mataram" }
        val cleanMsg = message.trim()

        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_NEW_TASK
            if (targetTab.isNotBlank()) putExtra(EXTRA_TARGET_TAB, targetTab.trim())
            if (targetSubTab.isNotBlank()) putExtra(EXTRA_TARGET_SUBTAB, targetSubTab.trim())
        }

        val notifId = (cleanId.hashCode() and 0x7fffffff).let { if (it == 0) 1 else it }
        val pendingFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val pendingIntent = PendingIntent.getActivity(context, notifId, intent, pendingFlags)

        val accentColor = when (severity.lowercase()) {
            "urgent" -> Color.parseColor("#EF4444")
            "warning" -> Color.parseColor("#F59E0B")
            else -> Color.parseColor("#D4A853")
        }

        val priority = if (severity.equals("urgent", ignoreCase = true)) {
            NotificationCompat.PRIORITY_MAX
        } else {
            NotificationCompat.PRIORITY_HIGH
        }

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_launcher_mono)
            .setColor(accentColor)
            .setContentTitle(cleanTitle)
            .setContentText(cleanMsg)
            .setStyle(NotificationCompat.BigTextStyle().bigText(cleanMsg))
            .setPriority(priority)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setContentIntent(pendingIntent)

        return try {
            NotificationManagerCompat.from(context).notify(notifId, builder.build())
            true
        } catch (_: SecurityException) {
            false
        } catch (_: Exception) {
            false
        }
    }

    private fun resolveServerBaseUrl(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val saved = prefs.getString(KEY_SERVER_URL, null)?.trim()
        val raw = if (!saved.isNullOrBlank() && (saved.startsWith("https://") || saved.startsWith("http://"))) {
            saved
        } else {
            context.getString(R.string.dashboard_url)
        }
        val uri = Uri.parse(raw)
        val scheme = uri.scheme ?: return ""
        val authority = uri.authority ?: return ""
        return "$scheme://$authority"
    }

    fun pollAndNotify(context: Context) {
        if (!isEnabled(context) || !hasNotificationPermission(context)) return

        val baseUrl = resolveServerBaseUrl(context)
        if (baseUrl.isBlank()) return

        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val authToken = prefs.getString(KEY_AUTH_TOKEN, null)?.trim().orEmpty()
        val cookieHeader = try {
            CookieManager.getInstance().getCookie(baseUrl)?.trim().orEmpty()
        } catch (_: Exception) {
            ""
        }

        if (authToken.isEmpty() && cookieHeader.isEmpty()) return

        var conn: HttpURLConnection? = null
        try {
            val endpoint = URL("$baseUrl/api/notifications")
            conn = (endpoint.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8000
                readTimeout = 10000
                useCaches = false
                setRequestProperty("Accept", "application/json")
                setRequestProperty("X-Requested-With", "XMLHttpRequest")
                if (cookieHeader.isNotEmpty()) {
                    setRequestProperty("Cookie", cookieHeader)
                }
                if (authToken.isNotEmpty()) {
                    setRequestProperty("Authorization", "Bearer $authToken")
                }
            }

            val code = conn.responseCode
            if (code == HttpURLConnection.HTTP_UNAUTHORIZED) {
                setAuthToken(context, null)
                return
            }
            if (code !in 200..299) return

            val body = BufferedReader(InputStreamReader(conn.inputStream)).use { it.readText() }
            val json = JSONObject(body)
            val arr = json.optJSONArray("notifications") ?: return

            val initialized = prefs.getBoolean(KEY_INITIALIZED, false)
            val seen = readSeenIds(context)

            if (!initialized) {
                for (i in 0 until arr.length()) {
                    val item = arr.optJSONObject(i) ?: continue
                    val id = item.optString("id", "").trim()
                    if (id.isNotEmpty()) seen.add(id)
                }
                writeSeenIds(context, seen, true)
                return
            }

            val toNotify = ArrayList<JSONObject>()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val id = item.optString("id", "").trim()
                if (id.isEmpty()) continue
                val isRead = item.optBoolean("isRead", false)
                if (!seen.contains(id)) {
                    seen.add(id)
                    if (!isRead) {
                        toNotify.add(item)
                    }
                }
            }

            writeSeenIds(context, seen, true)

            if (toNotify.isEmpty()) return

            val limited = if (toNotify.size > MAX_PER_POLL) {
                toNotify.subList(0, MAX_PER_POLL)
            } else {
                toNotify
            }
            // Show oldest of the new batch first so newest sits on top in shade.
            for (item in limited.asReversed()) {
                showNotification(
                    context = context,
                    id = item.optString("id", ""),
                    title = item.optString("title", "Aston Inn Mataram"),
                    message = item.optString("message", ""),
                    targetTab = item.optString("targetTab", ""),
                    targetSubTab = item.optString("targetSubTab", ""),
                    severity = item.optString("severity", "info")
                )
            }
        } catch (_: Exception) {
            // Network or JSON error; next poll will retry
        } finally {
            try {
                conn?.disconnect()
            } catch (_: Exception) {
            }
        }
    }
}
