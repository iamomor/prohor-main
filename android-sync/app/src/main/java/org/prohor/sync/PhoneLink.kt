package org.prohor.sync

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.net.URL
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.net.ssl.HttpsURLConnection
import org.json.JSONObject

class LinkStore(context: Context) {
    private val prefs = context.getSharedPreferences("phone-sync", Context.MODE_PRIVATE)
    private val alias = "prohor-phone-link"
    private val scope = "${BuildConfig.PROHOR_ORIGIN}|${BuildConfig.SYNTHETIC_PILOT}|${BuildConfig.REAL_DATA_ENABLED}"

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }

    private fun encrypt(value: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        val encrypted = cipher.iv + cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        return Base64.encodeToString(encrypted, Base64.NO_WRAP)
    }

    private fun decrypt(value: String): String {
        val encrypted = Base64.decode(value, Base64.NO_WRAP)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, encrypted.copyOfRange(0, 12)))
        return cipher.doFinal(encrypted.copyOfRange(12, encrypted.size)).toString(Charsets.UTF_8)
    }

    fun save(token: String) {
        prefs.edit().clear().putString("scope", scope).putString("link", encrypt(token)).apply()
    }

    fun token(): String? {
        if (prefs.getString("scope", null) != scope) return null
        return prefs.getString("link", null)?.let {
            runCatching { decrypt(it) }.getOrElse { clear(); null }
        }
    }

    fun hasHealthConsent() = prefs.getString("scope", null) == scope && prefs.getBoolean("health-consent", false)
    fun allowHealthSync(expectedToken: String): Boolean {
        if (token() != expectedToken) return false
        prefs.edit().putBoolean("health-consent", true).apply()
        return true
    }

    fun digest(value: String): String = Base64.encodeToString(
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray()), Base64.NO_WRAP)
    fun acknowledged() = prefs.getString("ack", null)?.let { runCatching { decrypt(it) }.getOrNull() }
    fun lastSync() = prefs.getLong("last", 0L)
    fun historyThrough(selection: String) = prefs.getString("history_" + selection, null)
    fun markHistoryThrough(selection: String, through: String) {
        prefs.edit().putString("history_" + selection, through).apply()
    }
    fun markAcknowledged(value: String) {
        prefs.edit().putString("ack", encrypt(digest(value))).apply()
    }
    fun markUploaded() {
        prefs.edit().putLong("last", System.currentTimeMillis()).apply()
    }
    fun clear() {
        prefs.edit().clear().apply()
    }
}

object PhoneApi {
    fun verifyLink(token: String): Int = request("PUT", JSONObject().put("entries", org.json.JSONArray()), token)

    fun token(): String = Base64.encodeToString(ByteArray(32).also(SecureRandom()::nextBytes),
        Base64.NO_WRAP or Base64.NO_PADDING or Base64.URL_SAFE)
    fun request(method: String, body: JSONObject? = null, token: String? = null): Int {
        val endpoint = URL(BuildConfig.PROHOR_ORIGIN + "/api/jibonrekha/phone-sync")
        require(endpoint.protocol == "https" && endpoint.userInfo == null)
        val connection = endpoint.openConnection() as HttpsURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = 8_000
            connection.readTimeout = 10_000
            connection.instanceFollowRedirects = false
            connection.useCaches = false
            if (BuildConfig.REAL_DATA_ENABLED) connection.setRequestProperty("X-PROHOR-Data-Mode", "health-connect")
            if (token != null) connection.setRequestProperty("Authorization", "Bearer $token")
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json")
                connection.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            }
            return connection.responseCode
        } finally {
            connection.disconnect()
        }
    }
}
