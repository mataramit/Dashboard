package com.displaygrid.agent

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED || action == "android.intent.action.QUICKBOOT_POWERON") {
            AgentForegroundService.applyDefaultVolume(context)
            val prefs = context.getSharedPreferences(AgentForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
            val deviceId = prefs.getString(AgentForegroundService.KEY_DEVICE_ID, "") ?: ""
            if (deviceId.isNotEmpty()) {
                AgentForegroundService.start(context, applyBootVolume = true)
            } else {
                AgentForegroundService.startVolumeOnly(context)
            }
        }
    }
}
