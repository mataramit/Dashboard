package com.astonmataram.wifi

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock

class NotificationPollReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        val appCtx = context.applicationContext
        if (!NotificationHelper.isEnabled(appCtx) || !NotificationHelper.hasNotificationPermission(appCtx)) {
            cancel(appCtx)
            return
        }

        // Schedule next cycle right away so transient errors don't stop polling.
        scheduleNext(appCtx, INTERVAL_MS)

        val pendingResult = goAsync()
        Thread {
            try {
                NotificationHelper.pollAndNotify(appCtx)
            } finally {
                pendingResult.finish()
            }
        }.start()
    }

    companion object {
        private const val REQ_CODE = 4401
        private const val ACTION_POLL = "com.astonmataram.wifi.ACTION_POLL_NOTIFICATIONS"
        const val INTERVAL_MS = 2 * 60 * 1000L // 2 minutes (Doze may defer unless battery exemption is granted)

        private fun buildIntent(context: Context): PendingIntent {
            val intent = Intent(context, NotificationPollReceiver::class.java).apply {
                action = ACTION_POLL
            }
            val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }
            return PendingIntent.getBroadcast(context, REQ_CODE, intent, flags)
        }

        fun scheduleNext(context: Context, delayMs: Long = INTERVAL_MS) {
            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val pending = buildIntent(context)
            val triggerAt = SystemClock.elapsedRealtime() + delayMs
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setAndAllowWhileIdle(
                        AlarmManager.ELAPSED_REALTIME_WAKEUP,
                        triggerAt,
                        pending
                    )
                } else {
                    alarmManager.set(
                        AlarmManager.ELAPSED_REALTIME_WAKEUP,
                        triggerAt,
                        pending
                    )
                }
            } catch (_: Exception) {
            }
        }

        fun cancel(context: Context) {
            try {
                val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
                alarmManager.cancel(buildIntent(context))
            } catch (_: Exception) {
            }
        }
    }
}
