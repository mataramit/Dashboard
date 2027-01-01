package com.astonmataram.wifi

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.BroadcastReceiver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.location.LocationManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.Uri
import android.net.http.SslError
import android.net.wifi.ScanResult
import android.net.wifi.WifiInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.provider.Settings
import android.text.InputType
import android.util.Base64
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.location.LocationManagerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

class MainActivity : Activity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var topProgressBar: ProgressBar
    private lateinit var loadingOverlay: LinearLayout
    private lateinit var loadingStatusText: TextView
    private lateinit var errorOverlay: LinearLayout
    private lateinit var errorDetailText: TextView

    private lateinit var wifiManager: WifiManager
    private lateinit var connectivityManager: ConnectivityManager

    private val mainHandler = Handler(Looper.getMainLooper())
    private var rootMountCheckRunnable: Runnable? = null
    private var hasRenderedContent = false
    private var mainFrameFailed = false

    @Volatile
    private var latestWifiInfo: WifiInfo? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var cameraOutputUri: Uri? = null
    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var backInvokedCallback: OnBackInvokedCallback? = null
    private var pendingNotificationTarget: Pair<String, String>? = null

    private val scanReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == WifiManager.SCAN_RESULTS_AVAILABLE_ACTION) {
                dispatchJsEvent("aston-wifi-scan-ready")
            }
        }
    }

    companion object {
        private const val PREFS_NAME = "aston_apk_prefs"
        private const val KEY_SERVER_URL = "server_url"
        private const val REQ_PERMISSIONS = 1001
        private const val REQ_FILE_CHOOSER = 1002
        private const val REQ_WEB_MEDIA_PERMS = 1003
        private const val REQ_NOTIFICATIONS = 1004
    }

    private fun getSavedServerUrl(): String {
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val saved = prefs.getString(KEY_SERVER_URL, null)?.trim()
        return if (!saved.isNullOrBlank() && (saved.startsWith("https://") || saved.startsWith("http://"))) {
            saved
        } else {
            getString(R.string.dashboard_url)
        }
    }

    private fun saveServerUrl(url: String) {
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SERVER_URL, url.trim())
            .apply()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.statusBarColor = Color.parseColor("#071122")
        window.navigationBarColor = Color.parseColor("#071122")

        wifiManager = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
        connectivityManager = applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

        buildUiHierarchy()
        configureWebView()
        registerWifiNetworkCallback()
        registerBackHandler()

        NotificationHelper.ensureChannel(this)
        captureNotificationIntent(intent)
        captureAppLinkIntent(intent)
        if (NotificationHelper.isEnabled(this) && NotificationHelper.hasNotificationPermission(this)) {
            NotificationPollReceiver.scheduleNext(this, 30_000L)
        }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            loadDashboardUrl(clearCacheFirst = false)
        }
    }

    override fun onNewIntent(intent: Intent?) {
        super.onNewIntent(intent)
        if (intent != null) {
            setIntent(intent)
        }
        captureNotificationIntent(intent)
        captureAppLinkIntent(intent)
        flushPendingNotificationTarget()
    }

    private fun captureAppLinkIntent(intent: Intent?) {
        if (intent?.action != Intent.ACTION_VIEW) return
        val data = intent.data ?: return
        val scheme = data.scheme?.lowercase().orEmpty()
        if (scheme == "astonmataram" || (scheme == "https" && data.host.equals("astonim.my.id", ignoreCase = true))) {
            intent.data = null
            intent.action = Intent.ACTION_MAIN
        }
    }

    private fun captureNotificationIntent(intent: Intent?) {
        val tab = intent?.getStringExtra(NotificationHelper.EXTRA_TARGET_TAB)?.trim().orEmpty()
        val subTab = intent?.getStringExtra(NotificationHelper.EXTRA_TARGET_SUBTAB)?.trim().orEmpty()
        if (tab.isNotEmpty()) {
            pendingNotificationTarget = tab to subTab
            intent?.removeExtra(NotificationHelper.EXTRA_TARGET_TAB)
            intent?.removeExtra(NotificationHelper.EXTRA_TARGET_SUBTAB)
        }
    }

    private fun flushPendingNotificationTarget() {
        val target = pendingNotificationTarget ?: return
        if (!hasRenderedContent || !::webView.isInitialized) return
        pendingNotificationTarget = null
        val detail = JSONObject().apply {
            put("targetTab", target.first)
            if (target.second.isNotEmpty()) {
                put("targetSubTab", target.second)
            }
        }.toString()
        runOnUiThread {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('aston-notification-open', { detail: $detail }));",
                null
            )
        }
    }

    private fun dp(value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()
    }

    private fun buildUiHierarchy() {
        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#081428"))
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        webView = WebView(this).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#081428"))
        }
        rootContainer.addView(webView)

        topProgressBar = ProgressBar(
            this,
            null,
            android.R.attr.progressBarStyleHorizontal
        ).apply {
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                dp(3),
                Gravity.TOP
            )
            max = 100
            progressTintList = ColorStateList.valueOf(Color.parseColor("#D4A853"))
            progressBackgroundTintList = ColorStateList.valueOf(Color.parseColor("#132B52"))
            visibility = View.GONE
        }
        rootContainer.addView(topProgressBar)

        loadingOverlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#081428"))
            setPadding(dp(24), dp(24), dp(24), dp(24))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            visibility = View.VISIBLE
        }

        val spinner = ProgressBar(this).apply {
            indeterminateTintList = ColorStateList.valueOf(Color.parseColor("#D4A853"))
        }
        loadingOverlay.addView(spinner)

        val titleText = TextView(this).apply {
            text = "Aston Inn Mataram"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
            setPadding(0, dp(14), 0, dp(4))
            gravity = Gravity.CENTER
        }
        loadingOverlay.addView(titleText)

        loadingStatusText = TextView(this).apply {
            text = "Memuat Dashboard..."
            setTextColor(Color.parseColor("#CBD5E1"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            gravity = Gravity.CENTER
        }
        loadingOverlay.addView(loadingStatusText)

        val loadingSwitchBtn = Button(this).apply {
            text = "Ganti URL Server"
            setTextColor(Color.parseColor("#E7C675"))
            setBackgroundColor(Color.TRANSPARENT)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(dp(12), dp(16), dp(12), dp(8))
            setOnClickListener { showUrlSwitcherDialog() }
        }
        loadingOverlay.addView(loadingSwitchBtn)
        rootContainer.addView(loadingOverlay)

        errorOverlay = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#081428"))
            setPadding(dp(24), dp(24), dp(24), dp(24))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
            visibility = View.GONE
        }

        val cardBg = GradientDrawable().apply {
            setColor(Color.parseColor("#0E2242"))
            cornerRadius = dp(16).toFloat()
            setStroke(dp(1), Color.parseColor("#254578"))
        }

        val errorCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = cardBg
            setPadding(dp(20), dp(20), dp(20), dp(20))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
        }

        val errorHeading = TextView(this).apply {
            text = "Halaman Gagal Dimuat"
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
        }
        errorCard.addView(errorHeading)

        errorDetailText = TextView(this).apply {
            text = "Periksa koneksi internet / Wi-Fi atau coba ganti URL server."
            setTextColor(Color.parseColor("#CBD5E1"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
            setPadding(0, dp(8), 0, dp(16))
        }
        errorCard.addView(errorDetailText)

        val retryBtn = Button(this).apply {
            text = "Muat Ulang"
            setTextColor(Color.parseColor("#081428"))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#D4A853"))
                cornerRadius = dp(10).toFloat()
            }
            setOnClickListener { loadDashboardUrl(clearCacheFirst = true) }
        }
        errorCard.addView(retryBtn)

        val switchBtn = Button(this).apply {
            text = "Ganti URL Server"
            setTextColor(Color.parseColor("#E7C675"))
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#132B52"))
                cornerRadius = dp(10).toFloat()
                setStroke(dp(1), Color.parseColor("#254578"))
            }
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply {
                topMargin = dp(10)
            }
            setOnClickListener { showUrlSwitcherDialog() }
        }
        errorCard.addView(switchBtn)

        errorOverlay.addView(errorCard)
        rootContainer.addView(errorOverlay)

        setContentView(rootContainer)
    }

    private fun loadDashboardUrl(clearCacheFirst: Boolean) {
        val targetUrl = getSavedServerUrl()
        mainFrameFailed = false
        hasRenderedContent = false
        errorOverlay.visibility = View.GONE
        loadingOverlay.visibility = View.VISIBLE
        loadingStatusText.text = "Menghubungkan ke ${Uri.parse(targetUrl).host ?: targetUrl}..."
        topProgressBar.visibility = View.VISIBLE
        topProgressBar.progress = 10

        if (clearCacheFirst) {
            webView.clearCache(true)
        }
        webView.loadUrl(targetUrl)
        scheduleRootMountCheck(targetUrl)
    }

    private fun scheduleRootMountCheck(targetUrl: String) {
        rootMountCheckRunnable?.let { mainHandler.removeCallbacks(it) }
        val check = Runnable {
            if (!hasRenderedContent && !mainFrameFailed) {
                webView.evaluateJavascript(
                    "(function(){ var r = document.getElementById('root'); return r ? r.childElementCount : -1; })()"
                ) { raw ->
                    val count = raw?.trim()?.toIntOrNull() ?: -1
                    if (count > 0) {
                        hasRenderedContent = true
                        loadingOverlay.visibility = View.GONE
                    } else if (!mainFrameFailed) {
                        showErrorOverlay(
                            "Tampilan tidak merespons dari $targetUrl.\nPastikan jaringan Wi-Fi bisa mengakses server atau coba ganti URL server."
                        )
                    }
                }
            }
        }
        rootMountCheckRunnable = check
        mainHandler.postDelayed(check, 12000)
    }

    private fun showErrorOverlay(detail: String) {
        loadingOverlay.visibility = View.GONE
        topProgressBar.visibility = View.GONE
        errorDetailText.text = detail
        errorOverlay.visibility = View.VISIBLE
    }

    private fun showUrlSwitcherDialog() {
        val prodUrl = getString(R.string.dashboard_url)
        val fallbackUrl = getString(R.string.fallback_dashboard_url)
        val currentUrl = getSavedServerUrl()

        val options = arrayOf(
            "Server Utama (Cloudflare)\n$prodUrl",
            "Server Alternatif (Shared Preview)\n$fallbackUrl",
            "Ketik URL Server Manual..."
        )

        AlertDialog.Builder(this)
            .setTitle("Pilih Server Dashboard")
            .setItems(options) { _, which ->
                when (which) {
                    0 -> {
                        saveServerUrl(prodUrl)
                        loadDashboardUrl(clearCacheFirst = true)
                    }
                    1 -> {
                        saveServerUrl(fallbackUrl)
                        loadDashboardUrl(clearCacheFirst = true)
                    }
                    2 -> {
                        val input = EditText(this).apply {
                            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
                            setText(currentUrl)
                            setSelection(text.length)
                        }
                        AlertDialog.Builder(this)
                            .setTitle("Masukkan URL Dashboard")
                            .setView(input)
                            .setPositiveButton("Simpan & Muat") { _, _ ->
                                val entered = input.text.toString().trim()
                                if (entered.startsWith("https://") || entered.startsWith("http://")) {
                                    saveServerUrl(entered)
                                    loadDashboardUrl(clearCacheFirst = true)
                                }
                            }
                            .setNegativeButton("Batal", null)
                            .show()
                    }
                }
            }
            .setNegativeButton("Tutup", null)
            .show()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebView() {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            cacheMode = WebSettings.LOAD_DEFAULT
            useWideViewPort = true
            loadWithOverviewMode = true
            userAgentString = userAgentString.replace("; wv", "") + " AstonMobileAPK/1.0"
        }

        webView.addJavascriptInterface(AstonWifiBridge(), "AstonAndroidWifi")

        webView.setDownloadListener { url, _, _, _, _ ->
            if (!url.isNullOrBlank() && (url.startsWith("http://") || url.startsWith("https://"))) {
                openExternalUri(Uri.parse(url))
            }
        }

        webView.webViewClient = object : WebViewClient() {
            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                super.onPageStarted(view, url, favicon)
                mainFrameFailed = false
                errorOverlay.visibility = View.GONE
                topProgressBar.visibility = View.VISIBLE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                CookieManager.getInstance().flush()
                if (!mainFrameFailed) {
                    verifyDomMounted(attemptsRemaining = 18)
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    mainFrameFailed = true
                    rootMountCheckRunnable?.let { mainHandler.removeCallbacks(it) }
                    val desc = error?.description?.toString() ?: "Koneksi gagal"
                    val code = error?.errorCode ?: -1
                    val failedUrl = request.url?.toString() ?: getSavedServerUrl()
                    showErrorOverlay("URL: $failedUrl\nError ($code): $desc")
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                super.onReceivedHttpError(view, request, errorResponse)
                if (request?.isForMainFrame == true && (errorResponse?.statusCode ?: 200) >= 500) {
                    mainFrameFailed = true
                    rootMountCheckRunnable?.let { mainHandler.removeCallbacks(it) }
                    val failedUrl = request.url?.toString() ?: getSavedServerUrl()
                    showErrorOverlay("URL: $failedUrl\nHTTP ${errorResponse?.statusCode}: Server tidak merespons.")
                }
            }

            override fun onReceivedSslError(
                view: WebView?,
                handler: SslErrorHandler?,
                error: SslError?
            ) {
                handler?.cancel()
                mainFrameFailed = true
                rootMountCheckRunnable?.let { mainHandler.removeCallbacks(it) }
                showErrorOverlay("Sertifikat HTTPS tidak valid atau jaringan memblokir SSL (${error?.primaryError}).")
            }

            override fun onRenderProcessGone(
                view: WebView?,
                detail: RenderProcessGoneDetail?
            ): Boolean {
                loadDashboardUrl(clearCacheFirst = true)
                return true
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val url = uri.toString()
                val scheme = uri.scheme?.lowercase() ?: return false

                if (scheme == "http" || scheme == "https") {
                    if (url.startsWith("https://wa.me/") ||
                        url.startsWith("https://api.whatsapp.com/")
                    ) {
                        openExternalUri(uri)
                        return true
                    }
                    return false
                }

                openExternalUri(uri)
                return true
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                super.onProgressChanged(view, newProgress)
                topProgressBar.progress = newProgress
                if (newProgress >= 100 && hasRenderedContent) {
                    topProgressBar.visibility = View.GONE
                }
            }

            override fun onGeolocationPermissionsShowPrompt(
                origin: String?,
                callback: GeolocationPermissions.Callback?
            ) {
                if (hasPermission(Manifest.permission.ACCESS_FINE_LOCATION) ||
                    hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
                ) {
                    callback?.invoke(origin, true, false)
                } else {
                    requestRuntimePermissions()
                    callback?.invoke(origin, true, false)
                }
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                runOnUiThread {
                    val needed = mutableListOf<String>()
                    if (request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) &&
                        !hasPermission(Manifest.permission.CAMERA)
                    ) {
                        needed.add(Manifest.permission.CAMERA)
                    }
                    if (request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) &&
                        !hasPermission(Manifest.permission.RECORD_AUDIO)
                    ) {
                        needed.add(Manifest.permission.RECORD_AUDIO)
                    }
                    if (needed.isEmpty()) {
                        request.grant(request.resources)
                    } else {
                        pendingWebPermissionRequest = request
                        ActivityCompat.requestPermissions(
                            this@MainActivity,
                            needed.toTypedArray(),
                            REQ_WEB_MEDIA_PERMS
                        )
                    }
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback

                val takePictureIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                var photoUri: Uri? = null
                try {
                    val photoFile = File.createTempFile(
                        "aston_cam_${System.currentTimeMillis()}",
                        ".jpg",
                        cacheDir
                    )
                    photoUri = FileProvider.getUriForFile(
                        this@MainActivity,
                        "${packageName}.fileprovider",
                        photoFile
                    )
                    cameraOutputUri = photoUri
                    takePictureIntent.putExtra(MediaStore.EXTRA_OUTPUT, photoUri)
                    takePictureIntent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                } catch (_: Exception) {
                    cameraOutputUri = null
                }

                val contentIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = fileChooserParams?.acceptTypes?.firstOrNull()?.takeIf { it.isNotBlank() } ?: "*/*"
                }

                val chooser = Intent(Intent.ACTION_CHOOSER).apply {
                    putExtra(Intent.EXTRA_INTENT, contentIntent)
                    putExtra(Intent.EXTRA_TITLE, "Pilih Foto / File")
                    if (photoUri != null) {
                        putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(takePictureIntent))
                    }
                }

                return try {
                    @Suppress("DEPRECATION")
                    startActivityForResult(chooser, REQ_FILE_CHOOSER)
                    true
                } catch (_: Exception) {
                    this@MainActivity.filePathCallback = null
                    false
                }
            }
        }
    }

    private fun registerBackHandler() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val cb = OnBackInvokedCallback {
                handleHardwareBack()
            }
            backInvokedCallback = cb
            onBackInvokedDispatcher.registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                cb
            )
        }
    }

    private fun handleHardwareBack() {
        if (!::webView.isInitialized) return
        webView.evaluateJavascript(
            "(function(){ if (typeof window.__astonHandleBack === 'function') { window.__astonHandleBack(); return 'spa'; } return 'none'; })()"
        ) { result ->
            val mode = result?.trim()?.trim('"') ?: "none"
            if (mode == "none" && webView.canGoBack()) {
                webView.goBack()
            }
            // Never close the app on Back press; stay on Dashboard/Summary when at root.
        }
    }

    private fun openExternalUri(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: Exception) {
            // No handler app installed
        }
    }

    private fun registerWifiNetworkCallback() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                val request = NetworkRequest.Builder()
                    .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                    .build()
                val cb = object : ConnectivityManager.NetworkCallback(
                    ConnectivityManager.NetworkCallback.FLAG_INCLUDE_LOCATION_INFO
                ) {
                    override fun onCapabilitiesChanged(
                        network: Network,
                        networkCapabilities: NetworkCapabilities
                    ) {
                        val info = networkCapabilities.transportInfo as? WifiInfo
                        if (info != null) {
                            latestWifiInfo = info
                        }
                    }

                    override fun onLost(network: Network) {
                        latestWifiInfo = null
                    }
                }
                networkCallback = cb
                connectivityManager.registerNetworkCallback(request, cb)
            } catch (_: Exception) {
                // Fallback to WifiManager.connectionInfo
            }
        }
    }

    override fun onResume() {
        super.onResume()
        val filter = IntentFilter(WifiManager.SCAN_RESULTS_AVAILABLE_ACTION)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(scanReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(scanReceiver, filter)
        }
        if (hasRenderedContent) {
            dispatchJsEvent("aston-wifi-permissions")
            dispatchJsEvent("aston-notification-permission")
            flushPendingNotificationTarget()
        }
        if (NotificationHelper.isEnabled(this) && NotificationHelper.hasNotificationPermission(this)) {
            NotificationPollReceiver.scheduleNext(this, NotificationPollReceiver.INTERVAL_MS)
        }
    }

    private fun verifyDomMounted(attemptsRemaining: Int) {
        if (mainFrameFailed || hasRenderedContent || !::webView.isInitialized) return
        webView.evaluateJavascript(
            "(function(){ var r = document.getElementById('root'); return r ? r.childElementCount : 0; })()"
        ) { raw ->
            val count = raw?.trim()?.toIntOrNull() ?: 0
            if (count > 0) {
                hasRenderedContent = true
                topProgressBar.visibility = View.GONE
                loadingOverlay.visibility = View.GONE
                rootMountCheckRunnable?.let { mainHandler.removeCallbacks(it) }
                flushPendingNotificationTarget()
            } else if (attemptsRemaining > 0 && !mainFrameFailed) {
                mainHandler.postDelayed({
                    verifyDomMounted(attemptsRemaining - 1)
                }, 150)
            }
        }
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
        try {
            unregisterReceiver(scanReceiver)
        } catch (_: Exception) {
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        rootMountCheckRunnable?.let { mainHandler.removeCallbacks(it) }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backInvokedCallback?.let { cb ->
                try {
                    onBackInvokedDispatcher.unregisterOnBackInvokedCallback(cb)
                } catch (_: Exception) {
                }
            }
        }
        networkCallback?.let { cb ->
            try {
                connectivityManager.unregisterNetworkCallback(cb)
            } catch (_: Exception) {
            }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    @Suppress("DEPRECATION")
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        handleHardwareBack()
    }

    @Suppress("DEPRECATION")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_FILE_CHOOSER) {
            val callback = filePathCallback
            filePathCallback = null
            if (callback == null) return

            var results: Array<Uri>? = null
            if (resultCode == RESULT_OK) {
                val dataString = data?.dataString
                val clipData = data?.clipData
                if (clipData != null && clipData.itemCount > 0) {
                    results = Array(clipData.itemCount) { i -> clipData.getItemAt(i).uri }
                } else if (dataString != null) {
                    results = arrayOf(Uri.parse(dataString))
                } else if (cameraOutputUri != null) {
                    results = arrayOf(cameraOutputUri!!)
                }
            }
            callback.onReceiveValue(results)
            cameraOutputUri = null
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_PERMISSIONS) {
            dispatchJsEvent("aston-wifi-permissions")
        } else if (requestCode == REQ_NOTIFICATIONS) {
            if (NotificationHelper.isEnabled(this) && NotificationHelper.hasNotificationPermission(this)) {
                NotificationHelper.ensureChannel(this)
                NotificationPollReceiver.scheduleNext(this, 20_000L)
            }
            dispatchJsEvent("aston-notification-permission")
        } else if (requestCode == REQ_WEB_MEDIA_PERMS) {
            val pending = pendingWebPermissionRequest
            pendingWebPermissionRequest = null
            if (pending != null) {
                val allGranted = grantResults.isNotEmpty() &&
                    grantResults.all { it == PackageManager.PERMISSION_GRANTED }
                if (allGranted) {
                    pending.grant(pending.resources)
                } else {
                    pending.deny()
                }
            }
        }
    }

    private fun hasPermission(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(this, permission) ==
            PackageManager.PERMISSION_GRANTED
    }

    private fun hasWifiScanPermissions(): Boolean {
        val fineOk = hasPermission(Manifest.permission.ACCESS_FINE_LOCATION)
        val nearbyOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            hasPermission(Manifest.permission.NEARBY_WIFI_DEVICES)
        } else {
            true
        }
        return fineOk && nearbyOk
    }

    private fun isLocationEnabled(): Boolean {
        val lm = getSystemService(Context.LOCATION_SERVICE) as LocationManager
        return LocationManagerCompat.isLocationEnabled(lm)
    }

    private fun requestRuntimePermissions() {
        val list = mutableListOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            list.add(Manifest.permission.NEARBY_WIFI_DEVICES)
        }
        val missing = list.filter { !hasPermission(it) }
        if (missing.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, missing.toTypedArray(), REQ_PERMISSIONS)
        } else if (!isLocationEnabled()) {
            try {
                startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
            } catch (_: Exception) {
            }
        }
    }

    private fun dispatchJsEvent(name: String) {
        runOnUiThread {
            if (::webView.isInitialized) {
                webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('$name'));",
                    null
                )
            }
        }
    }

    private fun freqToChannel(freqMhz: Int): Int {
        return when {
            freqMhz == 2484 -> 14
            freqMhz in 2412..2472 -> (freqMhz - 2407) / 5
            freqMhz in 5180..5885 -> (freqMhz - 5000) / 5
            freqMhz in 5955..7115 -> (freqMhz - 5950) / 5
            else -> 0
        }
    }

    private fun freqToBand(freqMhz: Int): String {
        return when {
            freqMhz in 2400..2500 -> "2.4 GHz"
            freqMhz in 5000..5900 -> "5 GHz"
            freqMhz >= 5925 -> "6 GHz"
            else -> "—"
        }
    }

    private fun intToIp(ip: Int): String {
        if (ip == 0) return ""
        return "${ip and 0xff}.${ip shr 8 and 0xff}.${ip shr 16 and 0xff}.${ip shr 24 and 0xff}"
    }

    @Suppress("DEPRECATION")
    private fun getActiveWifiInfo(): WifiInfo? {
        return latestWifiInfo ?: wifiManager.connectionInfo
    }

    private fun cleanSsid(raw: String?): String {
        if (raw.isNullOrBlank()) return ""
        val trimmed = raw.trim().removePrefix("\"").removeSuffix("\"")
        if (trimmed == "<unknown ssid>") return ""
        return trimmed
    }

    private fun isWifiTransportActive(): Boolean {
        val active = connectivityManager.activeNetwork ?: return false
        val caps = connectivityManager.getNetworkCapabilities(active) ?: return false
        return caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
    }

    private fun wifiStandardLabel(info: WifiInfo): String {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return ""
        return when (info.wifiStandard) {
            ScanResult.WIFI_STANDARD_11BE -> "Wi-Fi 7 (802.11be)"
            ScanResult.WIFI_STANDARD_11AX -> "Wi-Fi 6 (802.11ax)"
            ScanResult.WIFI_STANDARD_11AC -> "Wi-Fi 5 (802.11ac)"
            ScanResult.WIFI_STANDARD_11N -> "Wi-Fi 4 (802.11n)"
            ScanResult.WIFI_STANDARD_LEGACY -> "802.11a/b/g"
            else -> ""
        }
    }

    private fun channelWidthMhz(sr: ScanResult): Int {
        return when (sr.channelWidth) {
            ScanResult.CHANNEL_WIDTH_20MHZ -> 20
            ScanResult.CHANNEL_WIDTH_40MHZ -> 40
            ScanResult.CHANNEL_WIDTH_80MHZ -> 80
            ScanResult.CHANNEL_WIDTH_160MHZ,
            ScanResult.CHANNEL_WIDTH_80MHZ_PLUS_MHZ -> 160
            else -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                sr.channelWidth == ScanResult.CHANNEL_WIDTH_320MHZ
            ) {
                320
            } else {
                20
            }
        }
    }

    inner class AstonWifiBridge {
        @JavascriptInterface
        fun isAvailable(): Boolean = true

        @JavascriptInterface
        fun getBridgeVersion(): String = "1.4.0"

        @JavascriptInterface
        fun isBiometricSupported(): Boolean =
            BiometricHelper.isSupported(this@MainActivity)

        @JavascriptInterface
        fun getBiometricStatusJson(): String =
            BiometricHelper.getStatusJson(this@MainActivity)

        @JavascriptInterface
        fun saveBiometricHint(
            credentialId: String,
            username: String,
            displayName: String,
            alias: String
        ) {
            BiometricHelper.saveHint(
                this@MainActivity,
                credentialId,
                username,
                displayName,
                alias
            )
        }

        @JavascriptInterface
        fun clearBiometricEnrollment(deleteKey: Boolean) {
            BiometricHelper.clearEnrollment(this@MainActivity, deleteKey)
        }

        @JavascriptInterface
        fun startBiometricEnroll(
            challengeBase64Url: String,
            alias: String,
            title: String,
            subtitle: String
        ) {
            runOnUiThread {
                BiometricHelper.authenticateAndSign(
                    activity = this@MainActivity,
                    enroll = true,
                    rawAlias = alias,
                    challengeBase64Url = challengeBase64Url,
                    title = title,
                    subtitle = subtitle
                ) { result ->
                    runOnUiThread {
                        if (::webView.isInitialized) {
                            val detail = result.toString()
                            webView.evaluateJavascript(
                                "window.dispatchEvent(new CustomEvent('aston-biometric-result', { detail: $detail }));",
                                null
                            )
                        }
                    }
                }
            }
        }

        @JavascriptInterface
        fun startBiometricSign(
            challengeBase64Url: String,
            alias: String,
            title: String,
            subtitle: String
        ) {
            runOnUiThread {
                BiometricHelper.authenticateAndSign(
                    activity = this@MainActivity,
                    enroll = false,
                    rawAlias = alias,
                    challengeBase64Url = challengeBase64Url,
                    title = title,
                    subtitle = subtitle
                ) { result ->
                    runOnUiThread {
                        if (::webView.isInitialized) {
                            val detail = result.toString()
                            webView.evaluateJavascript(
                                "window.dispatchEvent(new CustomEvent('aston-biometric-result', { detail: $detail }));",
                                null
                            )
                        }
                    }
                }
            }
        }

        @JavascriptInterface
        fun isNotificationSupported(): Boolean = true

        @JavascriptInterface
        fun hasNotificationPermission(): Boolean =
            NotificationHelper.hasNotificationPermission(this@MainActivity)

        @JavascriptInterface
        fun isNotificationsEnabled(): Boolean =
            NotificationHelper.isEnabled(this@MainActivity)

        @JavascriptInterface
        fun isBatteryOptimizationIgnored(): Boolean =
            NotificationHelper.isBatteryOptimizationIgnored(this@MainActivity)

        @JavascriptInterface
        fun requestNotificationPermission() {
            runOnUiThread {
                NotificationHelper.ensureChannel(this@MainActivity)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                    !NotificationHelper.hasRuntimePostPermission(this@MainActivity)
                ) {
                    ActivityCompat.requestPermissions(
                        this@MainActivity,
                        arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                        REQ_NOTIFICATIONS
                    )
                } else if (!NotificationHelper.hasNotificationPermission(this@MainActivity)) {
                    openAppNotificationSettings()
                } else {
                    NotificationHelper.setEnabled(this@MainActivity, true)
                    NotificationPollReceiver.scheduleNext(this@MainActivity, 20_000L)
                    dispatchJsEvent("aston-notification-permission")
                }
            }
        }

        @JavascriptInterface
        fun openNotificationSettings() {
            runOnUiThread {
                openAppNotificationSettings()
            }
        }

        @JavascriptInterface
        fun requestBatteryOptimizationExemption() {
            runOnUiThread {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    try {
                        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                            data = Uri.parse("package:$packageName")
                        }
                        startActivity(intent)
                    } catch (_: Exception) {
                        try {
                            startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                        } catch (_: Exception) {
                        }
                    }
                }
            }
        }

        @JavascriptInterface
        fun setNotificationsEnabled(enabled: Boolean) {
            NotificationHelper.setEnabled(this@MainActivity, enabled)
            if (enabled && NotificationHelper.hasNotificationPermission(this@MainActivity)) {
                NotificationHelper.ensureChannel(this@MainActivity)
                NotificationPollReceiver.scheduleNext(this@MainActivity, 20_000L)
            } else {
                NotificationPollReceiver.cancel(this@MainActivity)
            }
            dispatchJsEvent("aston-notification-permission")
        }

        @JavascriptInterface
        fun setNotificationAuthToken(token: String) {
            NotificationHelper.setAuthToken(this@MainActivity, token)
            if (token.isNotBlank() &&
                NotificationHelper.isEnabled(this@MainActivity) &&
                NotificationHelper.hasNotificationPermission(this@MainActivity)
            ) {
                NotificationPollReceiver.scheduleNext(this@MainActivity, 20_000L)
            }
        }

        @JavascriptInterface
        fun syncSeenNotificationIds(idsJson: String) {
            NotificationHelper.markSeenIdsFromJson(this@MainActivity, idsJson)
        }

        @JavascriptInterface
        fun showNativeNotification(
            id: String,
            title: String,
            message: String,
            targetTab: String,
            targetSubTab: String,
            severity: String
        ): Boolean {
            return NotificationHelper.showNotification(
                context = this@MainActivity,
                id = id,
                title = title,
                message = message,
                targetTab = targetTab,
                targetSubTab = targetSubTab,
                severity = severity
            )
        }

        @JavascriptInterface
        fun saveBase64File(base64Data: String, fileName: String, mimeType: String): Boolean {
            return try {
                val safeName = fileName
                    .replace(Regex("[^a-zA-Z0-9._-]+"), "_")
                    .trim('_', '.')
                    .ifBlank { "Aston_Inn_Mataram_Report" }
                val cleanMime = mimeType.ifBlank { "application/octet-stream" }
                val pureBase64 = base64Data.substringAfter("base64,", base64Data).trim()
                val bytes = Base64.decode(pureBase64, Base64.DEFAULT)

                // Always write a copy in app cache for instant View/Share preview
                val exportsDir = File(cacheDir, "exports").apply { mkdirs() }
                val cacheFile = File(exportsDir, safeName)
                FileOutputStream(cacheFile).use { out ->
                    out.write(bytes)
                    out.flush()
                }

                // Also persist to public Downloads/AstonInnMataram
                var savedToDownloads = false
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        val values = ContentValues().apply {
                            put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                            put(MediaStore.Downloads.MIME_TYPE, cleanMime)
                            put(
                                MediaStore.Downloads.RELATIVE_PATH,
                                "${Environment.DIRECTORY_DOWNLOADS}/AstonInnMataram"
                            )
                            put(MediaStore.Downloads.IS_PENDING, 1)
                        }
                        val resolver = contentResolver
                        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        if (uri != null) {
                            resolver.openOutputStream(uri)?.use { out ->
                                out.write(bytes)
                                out.flush()
                            }
                            values.clear()
                            values.put(MediaStore.Downloads.IS_PENDING, 0)
                            resolver.update(uri, values, null, null)
                            savedToDownloads = true
                        }
                    } else {
                        @Suppress("DEPRECATION")
                        val downloadsDir = File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                            "AstonInnMataram"
                        ).apply { mkdirs() }
                        val target = File(downloadsDir, safeName)
                        FileOutputStream(target).use { out ->
                            out.write(bytes)
                            out.flush()
                        }
                        savedToDownloads = true
                    }
                } catch (_: Exception) {
                    savedToDownloads = false
                }

                runOnUiThread {
                    val msg = if (savedToDownloads) {
                        "Tersimpan di Downloads/AstonInnMataram/$safeName"
                    } else {
                        "File siap dibuka: $safeName"
                    }
                    Toast.makeText(this@MainActivity, msg, Toast.LENGTH_LONG).show()

                    try {
                        val contentUri = FileProvider.getUriForFile(
                            this@MainActivity,
                            "${packageName}.fileprovider",
                            cacheFile
                        )
                        val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(contentUri, cleanMime)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        val shareIntent = Intent(Intent.ACTION_SEND).apply {
                            type = cleanMime
                            putExtra(Intent.EXTRA_STREAM, contentUri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        val chooser = Intent.createChooser(viewIntent, "Buka / Bagikan $safeName").apply {
                            putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(shareIntent))
                        }
                        startActivity(chooser)
                    } catch (_: Exception) {
                        // File is already saved in Downloads
                    }
                }
                true
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Gagal menyimpan file: ${e.message ?: "Error"}",
                        Toast.LENGTH_LONG
                    ).show()
                }
                false
            }
        }

        @JavascriptInterface
        fun printPage(jobName: String): Boolean {
            return try {
                runOnUiThread {
                    try {
                        val printManager = getSystemService(Context.PRINT_SERVICE) as PrintManager
                        val safeJob = jobName.trim().ifBlank { "Aston Inn Mataram Report" }
                        val adapter = webView.createPrintDocumentAdapter(safeJob)
                        val attributes = PrintAttributes.Builder()
                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4.asLandscape())
                            .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                            .build()
                        printManager.print(safeJob, adapter, attributes)
                    } catch (e: Exception) {
                        Toast.makeText(
                            this@MainActivity,
                            "Gagal membuka print: ${e.message ?: "Error"}",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun clearCacheAndData() {
            NotificationHelper.clearSessionState(this@MainActivity)
            NotificationPollReceiver.cancel(this@MainActivity)
            runOnUiThread {
                try {
                    webView.clearCache(true)
                    webView.clearFormData()
                    webView.clearHistory()
                    WebStorage.getInstance().deleteAllData()
                    CookieManager.getInstance().removeAllCookies(null)
                    CookieManager.getInstance().flush()
                } catch (_: Exception) {
                }
            }
        }

        private fun openAppNotificationSettings() {
            try {
                val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                        putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
                    }
                } else {
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                        data = Uri.parse("package:$packageName")
                    }
                }
                startActivity(intent)
            } catch (_: Exception) {
            }
        }

        @JavascriptInterface
        fun hasWifiPermissions(): Boolean = hasWifiScanPermissions() && isLocationEnabled()

        @JavascriptInterface
        fun requestPermissions() {
            runOnUiThread {
                requestRuntimePermissions()
            }
        }

        @JavascriptInterface
        fun openLocationSettings() {
            runOnUiThread {
                try {
                    startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun triggerScan(): Boolean {
            if (!hasWifiScanPermissions()) return false
            return try {
                @Suppress("DEPRECATION")
                wifiManager.startScan()
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        @Suppress("DEPRECATION")
        fun getConnectionSnapshotJson(): String {
            val permOk = hasWifiScanPermissions()
            val locOk = isLocationEnabled()
            val wifiEnabled = wifiManager.isWifiEnabled
            val info = getActiveWifiInfo()
            val transportWifi = isWifiTransportActive()

            val rssi = info?.rssi ?: -127
            val freq = info?.frequency ?: 0
            val connected = wifiEnabled && info != null && rssi > -127 && (transportWifi || freq > 0)

            val json = JSONObject().apply {
                put("available", true)
                put("permissionGranted", permOk)
                put("locationEnabled", locOk)
                put("wifiEnabled", wifiEnabled)
                put("connected", connected)
                put("ssid", if (connected) cleanSsid(info?.ssid) else "")
                put("bssid", if (connected) (info?.bssid ?: "") else "")
                put("rssi", if (connected) rssi else JSONObject.NULL)
                put("linkSpeedMbps", if (connected) (info?.linkSpeed ?: 0) else JSONObject.NULL)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && connected) {
                    put("txLinkSpeedMbps", info?.txLinkSpeedMbps ?: info?.linkSpeed ?: 0)
                    put("rxLinkSpeedMbps", info?.rxLinkSpeedMbps ?: info?.linkSpeed ?: 0)
                }
                put("frequencyMhz", if (connected && freq > 0) freq else JSONObject.NULL)
                put("channel", if (connected && freq > 0) freqToChannel(freq) else JSONObject.NULL)
                put("band", if (connected && freq > 0) freqToBand(freq) else "")
                put("ipAddress", if (connected) intToIp(info?.ipAddress ?: 0) else "")
                put("gatewayIp", if (connected) intToIp(wifiManager.dhcpInfo?.gateway ?: 0) else "")
                put("wifiStandard", if (connected && info != null) wifiStandardLabel(info) else "")
                put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}".trim())
                put("androidVersion", Build.VERSION.RELEASE ?: "")
                put("timestamp", System.currentTimeMillis())
            }
            return json.toString()
        }

        @JavascriptInterface
        @SuppressLint("MissingPermission")
        @Suppress("DEPRECATION")
        fun getNearbyNetworksJson(): String {
            if (!hasWifiScanPermissions() || !isLocationEnabled()) {
                return "[]"
            }
            val currentBssid = getActiveWifiInfo()?.bssid?.lowercase() ?: ""
            val results = try {
                wifiManager.scanResults ?: emptyList()
            } catch (_: Exception) {
                emptyList()
            }

            val arr = JSONArray()
            results
                .sortedByDescending { it.level }
                .forEach { sr ->
                    val rawSsid = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        sr.wifiSsid?.toString()?.trim('"') ?: sr.SSID ?: ""
                    } else {
                        sr.SSID ?: ""
                    }
                    val freq = sr.frequency
                    val bssid = sr.BSSID ?: ""
                    val obj = JSONObject().apply {
                        put("ssid", rawSsid.ifBlank { "<Hidden SSID>" })
                        put("bssid", bssid)
                        put("rssi", sr.level)
                        put("frequencyMhz", freq)
                        put("channel", freqToChannel(freq))
                        put("channelWidthMhz", channelWidthMhz(sr))
                        put("band", freqToBand(freq))
                        put("capabilities", sr.capabilities ?: "")
                        put("isConnected", currentBssid.isNotBlank() && bssid.equals(currentBssid, ignoreCase = true))
                    }
                    arr.put(obj)
                }
            return arr.toString()
        }
    }
}
