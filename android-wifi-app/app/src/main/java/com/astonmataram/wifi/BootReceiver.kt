package com.astonmataram.wifi

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
            val appCtx = context.applicationContext
            if (NotificationHelper.isEnabled(appCtx) && NotificationHelper.hasNotificationPermission(appCtx)) {
                NotificationHelper.ensureChannel(appCtx)
                NotificationPollReceiver.scheduleNext(appCtx, 15_000L)
            }
        }
    }
}
