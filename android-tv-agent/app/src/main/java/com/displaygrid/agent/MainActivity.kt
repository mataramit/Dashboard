package com.displaygrid.agent

import android.app.Activity
import android.app.admin.DevicePolicyManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.Typeface
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import org.json.JSONObject
import java.util.concurrent.Executors

class MainActivity : Activity() {

    private val bgExecutor = Executors.newSingleThreadExecutor()

    private lateinit var serverInput: EditText
    private lateinit var codeInput: EditText
    private lateinit var connectBtn: Button
    private lateinit var localAdbBtn: Button
    private lateinit var unpairBtn: Button
    private lateinit var statusText: TextView
    private lateinit var infoText: TextView

    private val statusReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            refreshStatusView()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        buildTvUi()

        val prefs = getSharedPreferences(AgentForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
        val savedUrl = prefs.getString(AgentForegroundService.KEY_SERVER_URL, "") ?: ""
        val defaultUrl = getString(R.string.default_server_url)
        val resolvedDefault = if (!defaultUrl.contains("YOUR-DISPLAYGRID")) {
            AgentForegroundService.normalizeServerUrl(defaultUrl)
        } else {
            AgentForegroundService.DEFAULT_SERVER_URL
        }
        serverInput.setText(
            if (savedUrl.isNotEmpty() && !savedUrl.contains("YOUR-DISPLAYGRID")) {
                AgentForegroundService.normalizeServerUrl(savedUrl)
            } else {
                resolvedDefault
            }
        )

        val pairingFromIntent = intent?.getStringExtra("pairingCode") ?: ""
        if (pairingFromIntent.isNotEmpty()) {
            codeInput.setText(pairingFromIntent.uppercase())
        }

        val existingDeviceId = prefs.getString(AgentForegroundService.KEY_DEVICE_ID, "") ?: ""
        if (existingDeviceId.isNotEmpty()) {
            AgentForegroundService.start(this)
        }
        if (intent?.getBooleanExtra("initLocalAdb", false) == true) {
            authorizeLocalAdbNow()
        }
        refreshStatusView()
    }

    override fun onStart() {
        super.onStart()
        val filter = IntentFilter(AgentForegroundService.ACTION_STATUS_UPDATE)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(statusReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            registerReceiver(statusReceiver, filter)
        }
        refreshStatusView()
    }

    override fun onStop() {
        runCatching { unregisterReceiver(statusReceiver) }
        super.onStop()
    }

    private fun buildTvUi() {
        val scroll = ScrollView(this).apply {
            setBackgroundColor(Color.parseColor("#0F172A"))
            isFillViewport = true
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(72, 56, 72, 56)
            gravity = Gravity.CENTER_HORIZONTAL
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#1E293B"))
            setPadding(48, 44, 48, 44)
        }
        val cardParams = LinearLayout.LayoutParams(920, LinearLayout.LayoutParams.WRAP_CONTENT)
        card.layoutParams = cardParams

        val headerRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(0, 0, 0, 24)
        }

        val logoView = ImageView(this).apply {
            setImageResource(R.mipmap.ic_launcher)
            layoutParams = LinearLayout.LayoutParams(96, 96).apply {
                rightMargin = 28
            }
            scaleType = ImageView.ScaleType.FIT_CENTER
        }

        val titleCol = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
        }

        val title = TextView(this).apply {
            text = "Aston TV Agent"
            textSize = 26f
            setTypeface(null, Typeface.BOLD)
            setTextColor(Color.WHITE)
        }

        val subtitle = TextView(this).apply {
            text = "Aston Inn Mataram · Koneksi Lintas VLAN & Internet ke Dashboard"
            textSize = 14f
            setTextColor(Color.parseColor("#94A3B8"))
            setPadding(0, 6, 0, 0)
        }

        titleCol.addView(title)
        titleCol.addView(subtitle)
        headerRow.addView(logoView)
        headerRow.addView(titleCol)

        val serverLabel = TextView(this).apply {
            text = "URL Server Cloudflare Dashboard"
            textSize = 13f
            setTextColor(Color.parseColor("#CBD5E1"))
            setPadding(0, 0, 0, 8)
        }

        serverInput = EditText(this).apply {
            hint = AgentForegroundService.DEFAULT_SERVER_URL
            setTextColor(Color.WHITE)
            setHintTextColor(Color.parseColor("#64748B"))
            setBackgroundColor(Color.parseColor("#0F172A"))
            setPadding(24, 20, 24, 20)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
            isFocusable = true
        }

        val codeLabel = TextView(this).apply {
            text = "6-Digit Pairing Code (dari menu Tambah TV di Dashboard)"
            textSize = 13f
            setTextColor(Color.parseColor("#CBD5E1"))
            setPadding(0, 22, 0, 8)
        }

        codeInput = EditText(this).apply {
            hint = "Contoh: A8K2P9"
            setTextColor(Color.WHITE)
            setHintTextColor(Color.parseColor("#64748B"))
            setBackgroundColor(Color.parseColor("#0F172A"))
            setPadding(24, 20, 24, 20)
            textSize = 18f
            typeface = Typeface.MONOSPACE
            isFocusable = true
        }

        val btnRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            setPadding(0, 28, 0, 16)
        }

        connectBtn = Button(this).apply {
            text = "Hubungkan TV ke Server"
            setBackgroundColor(Color.parseColor("#2563EB"))
            setTextColor(Color.WHITE)
            setPadding(36, 20, 36, 20)
            isFocusable = true
            setOnClickListener { pairDeviceNow() }
        }

        unpairBtn = Button(this).apply {
            text = "Putuskan / Ganti TV"
            setBackgroundColor(Color.parseColor("#334155"))
            setTextColor(Color.WHITE)
            setPadding(32, 20, 32, 20)
            isFocusable = true
            setOnClickListener {
                getSharedPreferences(AgentForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .remove(AgentForegroundService.KEY_DEVICE_ID)
                    .remove(AgentForegroundService.KEY_DEVICE_NAME)
                    .putString(AgentForegroundService.KEY_LAST_STATUS, "Belum terhubung")
                    .apply()
                stopService(Intent(this@MainActivity, AgentForegroundService::class.java))
                refreshStatusView()
            }
        }
        val unpairParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { leftMargin = 20 }
        unpairBtn.layoutParams = unpairParams

        localAdbBtn = Button(this).apply {
            text = "Aktifkan ADB Lokal"
            setBackgroundColor(Color.parseColor("#0F766E"))
            setTextColor(Color.WHITE)
            setPadding(32, 20, 32, 20)
            isFocusable = true
            setOnClickListener { authorizeLocalAdbNow() }
        }
        val localAdbParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.WRAP_CONTENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { leftMargin = 20 }
        localAdbBtn.layoutParams = localAdbParams

        btnRow.addView(connectBtn)
        btnRow.addView(localAdbBtn)
        btnRow.addView(unpairBtn)

        statusText = TextView(this).apply {
            textSize = 14f
            typeface = Typeface.MONOSPACE
            setTextColor(Color.parseColor("#38BDF8"))
            setPadding(0, 16, 0, 8)
        }

        infoText = TextView(this).apply {
            textSize = 12f
            setTextColor(Color.parseColor("#94A3B8"))
            setPadding(0, 8, 0, 0)
        }

        card.addView(headerRow)
        card.addView(serverLabel)
        card.addView(serverInput)
        card.addView(codeLabel)
        card.addView(codeInput)
        card.addView(btnRow)
        card.addView(statusText)
        card.addView(infoText)

        root.addView(card)
        scroll.addView(root)
        setContentView(scroll)
    }

    private fun pairDeviceNow() {
        val serverUrl = AgentForegroundService.normalizeServerUrl(serverInput.text.toString())
        val code = codeInput.text.toString().trim().uppercase()

        if (!serverUrl.startsWith("http://") && !serverUrl.startsWith("https://")) {
            statusText.text = "ERROR: URL Server harus diawali https:// atau http://"
            return
        }
        if (code.length < 4) {
            statusText.text = "ERROR: Masukkan 6-digit Pairing Code dari dashboard"
            return
        }

        serverInput.setText(serverUrl)
        connectBtn.isEnabled = false
        statusText.text = "Menghubungi $serverUrl..."

        bgExecutor.execute {
            try {
                val body = JSONObject().apply {
                    put("pairingCode", code)
                    put("agentVersion", "Android-TV-APK-1.1")
                    put("model", "${Build.MANUFACTURER} ${Build.MODEL}")
                    put("osVersion", "Android TV ${Build.VERSION.RELEASE}")
                    put("serialNumber", Build.HARDWARE)
                }
                val resText = AgentForegroundService.postJson("$serverUrl/api/agent/pair", body)
                val resJson = JSONObject(resText)
                val dev = resJson.getJSONObject("device")
                val devId = dev.getString("id")
                val devName = dev.optString("name", devId)

                getSharedPreferences(AgentForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putString(AgentForegroundService.KEY_SERVER_URL, serverUrl)
                    .putString(AgentForegroundService.KEY_DEVICE_ID, devId)
                    .putString(AgentForegroundService.KEY_DEVICE_NAME, devName)
                    .putString(AgentForegroundService.KEY_LAST_STATUS, "Terhubung sebagai $devId ($devName)")
                    .apply()

                runOnUiThread {
                    connectBtn.isEnabled = true
                    AgentForegroundService.start(this@MainActivity)
                    refreshStatusView()
                    if (!LocalAdbClient.isAuthorizedCached(this@MainActivity)) {
                        authorizeLocalAdbNow()
                    }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    connectBtn.isEnabled = true
                    statusText.text = "Gagal terhubung: ${e.message}"
                }
            }
        }
    }

    private fun authorizeLocalAdbNow() {
        localAdbBtn.isEnabled = false
        statusText.text = "Mengaktifkan ADB Lokal (jika muncul pop-up di TV, pilih Always allow & OK)..."
        bgExecutor.execute {
            val res = LocalAdbClient.authorizeOrVerify(this@MainActivity, 25000)
            runOnUiThread {
                localAdbBtn.isEnabled = true
                res.fold(
                    onSuccess = {
                        getSharedPreferences(AgentForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
                            .edit()
                            .putString(AgentForegroundService.KEY_LAST_STATUS, "Kontrol Penuh ADB Lokal AKTIF (tanpa hapus akun)")
                            .apply()
                        refreshStatusView()
                    },
                    onFailure = { err ->
                        statusText.text = "ADB Lokal belum aktif: ${err.message}. Pastikan USB/Network Debugging ON."
                        refreshStatusView()
                    }
                )
            }
        }
    }

    private fun refreshStatusView() {
        val prefs = getSharedPreferences(AgentForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
        val devId = prefs.getString(AgentForegroundService.KEY_DEVICE_ID, "") ?: ""
        val devName = prefs.getString(AgentForegroundService.KEY_DEVICE_NAME, "") ?: ""
        val lastStatus = prefs.getString(AgentForegroundService.KEY_LAST_STATUS, "Siap dihubungkan") ?: "Siap dihubungkan"

        val dpm = getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        val isOwner = dpm.isDeviceOwnerApp(packageName)
        val isLocalAdb = LocalAdbClient.isAuthorizedCached(this)

        if (devId.isNotEmpty()) {
            statusText.text = "AKTIF: $devId ($devName)\n$lastStatus"
            unpairBtn.visibility = View.VISIBLE
        } else {
            statusText.text = "STATUS: $lastStatus"
            unpairBtn.visibility = View.GONE
        }

        val privilegeLabel = when {
            isOwner -> "Device Owner AKTIF"
            isLocalAdb -> "ADB Lokal (127.0.0.1:5555) AKTIF · Tanpa Reset Akun"
            else -> "Standar (klik 'Aktifkan ADB Lokal' untuk kontrol penuh)"
        }

        infoText.text = "Model: ${Build.MANUFACTURER} ${Build.MODEL} (Android ${Build.VERSION.RELEASE}) · " +
            "Hak Kontrol: $privilegeLabel\n" +
            "Agent berjalan otomatis di background & saat TV dinyalakan ulang."
    }
}
