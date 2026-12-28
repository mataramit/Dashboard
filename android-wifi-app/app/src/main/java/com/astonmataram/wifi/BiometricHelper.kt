package com.astonmataram.wifi

import android.app.Activity
import android.content.Context
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec

object BiometricHelper {
    private const val PREFS_NAME = "aston_biometric_prefs"
    private const val KEY_CREDENTIAL_ID = "credential_id"
    private const val KEY_USERNAME = "username_hint"
    private const val KEY_DISPLAY_NAME = "display_name_hint"
    private const val KEY_ALIAS = "keystore_alias"
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun isSupported(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            return false
        }
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val bm = context.getSystemService(BiometricManager::class.java) ?: return false
                bm.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) ==
                    BiometricManager.BIOMETRIC_SUCCESS
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val bm = context.getSystemService(BiometricManager::class.java) ?: return false
                @Suppress("DEPRECATION")
                bm.canAuthenticate() == BiometricManager.BIOMETRIC_SUCCESS
            } else {
                // Android 9 (API 28) does not have BiometricManager yet
                val pm = context.packageManager
                @Suppress("DEPRECATION")
                val fm = context.getSystemService(android.hardware.fingerprint.FingerprintManager::class.java)
                @Suppress("DEPRECATION")
                pm.hasSystemFeature(android.content.pm.PackageManager.FEATURE_FINGERPRINT) &&
                    fm != null &&
                    fm.isHardwareDetected &&
                    fm.hasEnrolledFingerprints()
            }
        } catch (_: Exception) {
            false
        }
    }

    fun getStatusJson(context: Context): String {
        val supported = isSupported(context)
        val p = prefs(context)
        val credId = p.getString(KEY_CREDENTIAL_ID, null)?.trim().orEmpty()
        val alias = p.getString(KEY_ALIAS, null)?.trim().orEmpty()
        val hasKey = alias.isNotEmpty() && hasKeystoreAlias(alias)
        val enrolled = supported && credId.isNotEmpty() && hasKey

        return JSONObject().apply {
            put("supported", supported)
            put("enrolled", enrolled)
            put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}".trim())
            if (enrolled) {
                put("credentialId", credId)
                put("username", p.getString(KEY_USERNAME, "") ?: "")
                put("displayName", p.getString(KEY_DISPLAY_NAME, "") ?: "")
                put("alias", alias)
            }
        }.toString()
    }

    fun saveHint(
        context: Context,
        credentialId: String,
        username: String,
        displayName: String,
        alias: String
    ) {
        prefs(context).edit()
            .putString(KEY_CREDENTIAL_ID, credentialId.trim())
            .putString(KEY_USERNAME, username.trim())
            .putString(KEY_DISPLAY_NAME, displayName.trim())
            .putString(KEY_ALIAS, alias.trim())
            .apply()
    }

    fun clearEnrollment(context: Context, deleteKey: Boolean) {
        val p = prefs(context)
        val alias = p.getString(KEY_ALIAS, null)?.trim().orEmpty()
        p.edit().clear().apply()
        if (deleteKey && alias.isNotEmpty()) {
            deleteKeystoreAlias(alias)
        }
    }

    private fun sanitizeAlias(raw: String): String {
        val clean = raw.replace(Regex("[^a-zA-Z0-9._-]"), "").take(80)
        return if (clean.isNotEmpty()) "aston_bio_$clean" else "aston_bio_default"
    }

    private fun hasKeystoreAlias(alias: String): Boolean {
        return try {
            val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            ks.containsAlias(alias)
        } catch (_: Exception) {
            false
        }
    }

    private fun deleteKeystoreAlias(alias: String) {
        try {
            val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            if (ks.containsAlias(alias)) {
                ks.deleteEntry(alias)
            }
        } catch (_: Exception) {
            // Ignore cleanup failure
        }
    }

    private fun generateEcKeyPair(alias: String): String {
        deleteKeystoreAlias(alias)
        val kpg = KeyPairGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_EC,
            ANDROID_KEYSTORE
        )
        val builder = KeyGenParameterSpec.Builder(
            alias,
            KeyProperties.PURPOSE_SIGN
        )
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .setUserAuthenticationRequired(true)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            builder.setUserAuthenticationParameters(
                0,
                KeyProperties.AUTH_BIOMETRIC_STRONG
            )
        } else {
            @Suppress("DEPRECATION")
            builder.setUserAuthenticationValidityDurationSeconds(-1)
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            builder.setInvalidatedByBiometricEnrollment(true)
        }

        kpg.initialize(builder.build())
        val pair = kpg.generateKeyPair()
        return Base64.encodeToString(
            pair.public.encoded,
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )
    }

    private fun decodeBase64Url(input: String): ByteArray {
        return Base64.decode(
            input.trim(),
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )
    }

    private fun encodeBase64Url(bytes: ByteArray): String {
        return Base64.encodeToString(
            bytes,
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )
    }

    fun authenticateAndSign(
        activity: Activity,
        enroll: Boolean,
        rawAlias: String,
        challengeBase64Url: String,
        title: String,
        subtitle: String,
        onResult: (JSONObject) -> Unit
    ) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P || !isSupported(activity)) {
            onResult(
                JSONObject().apply {
                    put("ok", false)
                    put("error", "Biometrik / sidik jari belum aktif atau tidak didukung di perangkat ini.")
                }
            )
            return
        }

        val alias = if (enroll) sanitizeAlias(rawAlias) else rawAlias.trim()
        val challengeBytes = try {
            decodeBase64Url(challengeBase64Url)
        } catch (_: Exception) {
            onResult(
                JSONObject().apply {
                    put("ok", false)
                    put("error", "Tantangan keamanan tidak valid.")
                }
            )
            return
        }

        val publicKeySpki: String?
        val signature: Signature
        try {
            if (enroll) {
                publicKeySpki = generateEcKeyPair(alias)
            } else {
                publicKeySpki = null
                if (alias.isEmpty() || !hasKeystoreAlias(alias)) {
                    onResult(
                        JSONObject().apply {
                            put("ok", false)
                            put("error", "Kunci biometrik perangkat tidak ditemukan. Login dengan password lalu aktifkan ulang.")
                        }
                    )
                    return
                }
            }

            val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            val privateKey = ks.getKey(alias, null) as? PrivateKey
                ?: throw IllegalStateException("Kunci privat tidak tersedia.")

            signature = Signature.getInstance("SHA256withECDSA")
            signature.initSign(privateKey)
        } catch (e: Exception) {
            if (enroll) {
                deleteKeystoreAlias(alias)
            }
            onResult(
                JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "Sidik jari telah berubah. Login dengan password lalu aktifkan ulang biometrik.")
                }
            )
            return
        }

        val cancellation = CancellationSignal()
        val promptBuilder = BiometricPrompt.Builder(activity)
            .setTitle(title.ifBlank { "Verifikasi Sidik Jari" })
            .setSubtitle(subtitle.ifBlank { "Aston Inn Mataram Dashboard" })
            .setNegativeButton(
                "Batal",
                activity.mainExecutor
            ) { _, _ ->
                onResult(
                    JSONObject().apply {
                        put("ok", false)
                        put("cancelled", true)
                        put("error", "Verifikasi sidik jari dibatalkan.")
                    }
                )
            }

        val prompt = promptBuilder.build()
        val cryptoObject = BiometricPrompt.CryptoObject(signature)

        try {
            prompt.authenticate(
                cryptoObject,
                cancellation,
                activity.mainExecutor,
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) {
                        try {
                            val authedSig = result?.cryptoObject?.signature
                                ?: throw IllegalStateException("Objek kriptografi biometrik hilang.")
                            authedSig.update(challengeBytes)
                            val signed = authedSig.sign()
                            onResult(
                                JSONObject().apply {
                                    put("ok", true)
                                    put("signature", encodeBase64Url(signed))
                                    put("alias", alias)
                                    put("deviceModel", "${Build.MANUFACTURER} ${Build.MODEL}".trim())
                                    if (publicKeySpki != null) {
                                        put("publicKeySpki", publicKeySpki)
                                    }
                                }
                            )
                        } catch (e: Exception) {
                            onResult(
                                JSONObject().apply {
                                    put("ok", false)
                                    put("error", e.message ?: "Gagal menandatangani verifikasi sidik jari.")
                                }
                            )
                        }
                    }

                    override fun onAuthenticationError(errorCode: Int, errString: CharSequence?) {
                        val isCancelled = errorCode == BiometricPrompt.BIOMETRIC_ERROR_USER_CANCELED ||
                            errorCode == BiometricPrompt.BIOMETRIC_ERROR_CANCELED
                        onResult(
                            JSONObject().apply {
                                put("ok", false)
                                put("cancelled", isCancelled)
                                put("error", errString?.toString() ?: "Verifikasi sidik jari gagal.")
                            }
                        )
                    }

                    override fun onAuthenticationFailed() {
                        // System prompt stays open and allows retry
                    }
                }
            )
        } catch (e: Exception) {
            onResult(
                JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "Gagal membuka dialog sidik jari.")
                }
            )
        }
    }
}
