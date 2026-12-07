package com.displaygrid.agent

import android.content.Context
import android.util.Base64
import java.io.DataInputStream
import java.io.IOException
import java.io.OutputStream
import java.math.BigInteger
import java.net.InetSocketAddress
import java.net.Socket
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.Signature
import java.security.interfaces.RSAPublicKey
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec

object LocalAdbClient {

    private const val ADB_HOST = "127.0.0.1"
    private const val ADB_PORT = 5555

    private const val A_CNXN = 0x4e584e43
    private const val A_AUTH = 0x48545541
    private const val A_OPEN = 0x4e45504f
    private const val A_OKAY = 0x59414b4f
    private const val A_CLSE = 0x45534c43
    private const val A_WRTE = 0x45545257

    private const val AUTH_TOKEN = 1
    private const val AUTH_SIGNATURE = 2
    private const val AUTH_RSAPUBLICKEY = 3

    private const val KEY_ADB_PRIV = "adb_rsa_priv_b64"
    private const val KEY_ADB_PUB = "adb_rsa_pub_b64"
    const val KEY_ADB_AUTHORIZED = "adb_local_authorized"

    private val SHA1_DIGEST_INFO_PREFIX = byteArrayOf(
        0x30, 0x21, 0x30, 0x09, 0x06, 0x05, 0x2b, 0x0e,
        0x03, 0x02, 0x1a, 0x05, 0x00, 0x04, 0x14
    )

    private val SAFE_PKG_REGEX = Regex("^[a-zA-Z0-9._]+$")

    data class AdbPacket(
        val command: Int,
        val arg0: Int,
        val arg1: Int,
        val data: ByteArray
    )

    fun isSafePackageName(pkg: String): Boolean {
        return pkg.isNotEmpty() && SAFE_PKG_REGEX.matches(pkg)
    }

    fun isAuthorizedCached(context: Context): Boolean {
        val prefs = context.getSharedPreferences(AgentForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getBoolean(KEY_ADB_AUTHORIZED, false)
    }

    fun authorizeOrVerify(context: Context, interactiveTimeoutMs: Int = 25000): Result<String> {
        return runCatching {
            val out = runShell(context, "id", interactiveTimeoutMs)
            val prefs = context.getSharedPreferences(AgentForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit().putBoolean(KEY_ADB_AUTHORIZED, true).apply()
            out.ifEmpty { "ADB Lokal aktif (uid=2000)" }
        }
    }

    fun runShell(context: Context, shellCommand: String, readTimeoutMs: Int = 8000): String {
        val keyPair = getOrCreateKeyPair(context)
        val socket = Socket()
        try {
            socket.connect(InetSocketAddress(ADB_HOST, ADB_PORT), 2500)
            socket.soTimeout = readTimeoutMs

            val inp = DataInputStream(socket.getInputStream())
            val out = socket.getOutputStream()

            // 1. Handshake CNXN
            writePacket(out, A_CNXN, 0x01000000, 256 * 1024, "host::\u0000".toByteArray(Charsets.UTF_8))

            var sentSig = false
            var sentPub = false
            while (true) {
                val pkt = readPacket(inp)
                when (pkt.command) {
                    A_CNXN -> break
                    A_AUTH -> {
                        if (pkt.arg0 == AUTH_TOKEN) {
                            if (!sentSig) {
                                val signature = signToken(keyPair.private, pkt.data)
                                writePacket(out, A_AUTH, AUTH_SIGNATURE, 0, signature)
                                sentSig = true
                            } else if (!sentPub) {
                                val pubPayload = encodeAdbPublicKey(keyPair.public as RSAPublicKey)
                                writePacket(out, A_AUTH, AUTH_RSAPUBLICKEY, 0, pubPayload)
                                sentPub = true
                            } else {
                                throw IOException("Otorisasi ADB Lokal ditolak di layar TV")
                            }
                        }
                    }
                    else -> throw IOException("Respon ADB tidak terduga: 0x${pkt.command.toString(16)}")
                }
            }

            context.getSharedPreferences(AgentForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_ADB_AUTHORIZED, true)
                .apply()

            // 2. Open shell stream
            val localId = 1
            var remoteId = 0
            writePacket(out, A_OPEN, localId, 0, "shell:$shellCommand\u0000".toByteArray(Charsets.UTF_8))

            val output = StringBuilder()
            while (true) {
                val pkt = try {
                    readPacket(inp)
                } catch (_: IOException) {
                    break
                }
                when (pkt.command) {
                    A_OKAY -> {
                        if (pkt.arg1 == localId) {
                            remoteId = pkt.arg0
                        }
                    }
                    A_WRTE -> {
                        if (pkt.arg1 == localId) {
                            if (pkt.data.isNotEmpty()) {
                                output.append(String(pkt.data, Charsets.UTF_8))
                            }
                            remoteId = pkt.arg0
                            writePacket(out, A_OKAY, localId, remoteId, null)
                        }
                    }
                    A_CLSE -> {
                        if (pkt.arg1 == localId) {
                            val targetRemote = if (remoteId != 0) remoteId else pkt.arg0
                            runCatching { writePacket(out, A_CLSE, localId, targetRemote, null) }
                            break
                        }
                    }
                }
            }
            return output.toString().trim()
        } finally {
            runCatching { socket.close() }
        }
    }

    @Synchronized
    private fun getOrCreateKeyPair(context: Context): KeyPair {
        val prefs = context.getSharedPreferences(AgentForegroundService.PREFS_NAME, Context.MODE_PRIVATE)
        val privB64 = prefs.getString(KEY_ADB_PRIV, null)
        val pubB64 = prefs.getString(KEY_ADB_PUB, null)
        if (!privB64.isNullOrEmpty() && !pubB64.isNullOrEmpty()) {
            val loaded = runCatching {
                val kf = KeyFactory.getInstance("RSA")
                val priv = kf.generatePrivate(PKCS8EncodedKeySpec(Base64.decode(privB64, Base64.NO_WRAP)))
                val pub = kf.generatePublic(X509EncodedKeySpec(Base64.decode(pubB64, Base64.NO_WRAP)))
                KeyPair(pub, priv)
            }.getOrNull()
            if (loaded != null) return loaded
        }

        val kpg = KeyPairGenerator.getInstance("RSA")
        kpg.initialize(2048)
        val generated = kpg.generateKeyPair()
        prefs.edit()
            .putString(KEY_ADB_PRIV, Base64.encodeToString(generated.private.encoded, Base64.NO_WRAP))
            .putString(KEY_ADB_PUB, Base64.encodeToString(generated.public.encoded, Base64.NO_WRAP))
            .putBoolean(KEY_ADB_AUTHORIZED, false)
            .apply()
        return generated
    }

    private fun signToken(privateKey: PrivateKey, token: ByteArray): ByteArray {
        val digestInfo = ByteArray(SHA1_DIGEST_INFO_PREFIX.size + token.size)
        System.arraycopy(SHA1_DIGEST_INFO_PREFIX, 0, digestInfo, 0, SHA1_DIGEST_INFO_PREFIX.size)
        System.arraycopy(token, 0, digestInfo, SHA1_DIGEST_INFO_PREFIX.size, token.size)
        val signature = Signature.getInstance("NONEwithRSA")
        signature.initSign(privateKey)
        signature.update(digestInfo)
        return signature.sign()
    }

    private fun encodeAdbPublicKey(pub: RSAPublicKey): ByteArray {
        val words = 64 // 2048-bit RSA
        val n = pub.modulus
        val r32 = BigInteger.ONE.shiftLeft(32)
        val n0 = n.mod(r32)
        val n0inv = r32.subtract(n0.modInverse(r32)).toInt()
        val r = BigInteger.ONE.shiftLeft(words * 32)
        val rr = r.multiply(r).mod(n)

        val buf = ByteBuffer.allocate(524).order(ByteOrder.LITTLE_ENDIAN)
        buf.putInt(words)
        buf.putInt(n0inv)
        putBigIntWords(buf, n, words)
        putBigIntWords(buf, rr, words)
        buf.putInt(pub.publicExponent.toInt())

        val b64 = Base64.encodeToString(buf.array(), Base64.NO_WRAP)
        return "$b64 displaygrid@tv\u0000".toByteArray(Charsets.UTF_8)
    }

    private fun putBigIntWords(buf: ByteBuffer, value: BigInteger, words: Int) {
        val mask = BigInteger.valueOf(0xFFFFFFFFL)
        var rem = value
        for (i in 0 until words) {
            buf.putInt(rem.and(mask).toInt())
            rem = rem.shiftRight(32)
        }
    }

    private fun writePacket(out: OutputStream, cmd: Int, arg0: Int, arg1: Int, data: ByteArray?) {
        val payload = data ?: ByteArray(0)
        var sum = 0
        for (b in payload) {
            sum += (b.toInt() and 0xFF)
        }
        val header = ByteBuffer.allocate(24).order(ByteOrder.LITTLE_ENDIAN)
        header.putInt(cmd)
        header.putInt(arg0)
        header.putInt(arg1)
        header.putInt(payload.size)
        header.putInt(sum)
        header.putInt(cmd xor -1)
        out.write(header.array())
        if (payload.isNotEmpty()) {
            out.write(payload)
        }
        out.flush()
    }

    private fun readPacket(inp: DataInputStream): AdbPacket {
        val headerBytes = ByteArray(24)
        inp.readFully(headerBytes)
        val header = ByteBuffer.wrap(headerBytes).order(ByteOrder.LITTLE_ENDIAN)
        val cmd = header.getInt()
        val arg0 = header.getInt()
        val arg1 = header.getInt()
        val len = header.getInt()
        header.getInt() // checksum
        val magic = header.getInt()
        if (magic != (cmd xor -1)) {
            throw IOException("Header ADB tidak valid")
        }
        if (len < 0 || len > 1024 * 1024) {
            throw IOException("Ukuran paket ADB tidak valid: $len")
        }
        val data = ByteArray(len)
        if (len > 0) {
            inp.readFully(data)
        }
        return AdbPacket(cmd, arg0, arg1, data)
    }
}
