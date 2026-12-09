package com.displaygrid.agent

import android.app.admin.DeviceAdminReceiver
import android.content.Context
import android.content.Intent

class DisplayGridDeviceAdmin : DeviceAdminReceiver() {
    override fun onEnabled(context: Context, intent: Intent) {
        super.onEnabled(context, intent)
    }
}
