package com.example.security

import android.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * PlayLive Multi-Layer Cryptographic Vault.
 *
 * 1. Stores all API endpoints, CDN hosts, and AES keys as rolling-XOR obfuscated byte arrays
 *    so static analysis (`strings classes.dex`, `jadx`, `apktool`) never reveals plaintext URLs or keys.
 * 2. Provides `PLV1:` AES-128-CBC stream URL & DRM key encryption/decryption compatible with
 *    the Web Admin Panel (`/web-admin/index.html`) so stream links stored in Firestore or
 *    local cache cannot be scraped in plaintext.
 */
object SecurityVault {

    private val MASTER_MASK = intArrayOf(
        0x5A, 0x3C, 0x7E, 0x19, 0xA4, 0x6B, 0xD2, 0x8F,
        0x41, 0xE7, 0x23, 0x9C, 0x55, 0xB8, 0x12, 0x77
    )

    private val PX_AES_KEY_BYTES = intArrayOf(57, 65, 65, 56, 234, 27, 140, 213, 55, 232, 84, 129, 87, 166, 69, 105)
    private val PX_AES_IV_BYTES = intArrayOf(13, 111, 28, 73, 206, 43, 147, 218, 75, 141, 55, 229, 48, 144, 20, 117)
    private val SUB_AES_KEY_BYTES = intArrayOf(56, 20, 65, 102, 213, 36, 205, 208, 18, 236, 29, 228, 106, 212, 0, 80)
    private val SUB_AES_IV_BYTES = intArrayOf(107, 15, 30, 65, 211, 112, 149, 240, 76, 147, 9, 228, 74, 175, 71, 114)
    private val SUB_AES_KEY2_BYTES = intArrayOf(55, 14, 59, 96, 141, 38, 147, 138, 1, 147, 84, 186, 79, 212, 0, 80)
    private val SUB_AES_IV2_BYTES = intArrayOf(49, 14, 59, 56, 214, 5, 192, 211, 50, 180, 43, 157, 54, 143, 65, 43)
    private val SUB_SRC_BYTES = intArrayOf(60, 125, 23, 75, 210, 2, 147, 245, 24, 153, 21, 129, 99, 161, 29, 83, 69, 4, 122, 198, 77, 189, 38, 96, 138, 11, 241, 101, 227, 33, 177, 255, 206, 143, 230, 186, 45, 61, 160, 198, 49, 176, 108, 248, 22, 212, 41, 103, 102, 39, 83, 47)
    private val SUB_DST_BYTES = intArrayOf(59, 122, 18, 78, 219, 11, 156, 250, 28, 157, 3, 151, 102, 164, 24, 86, 67, 2, 106, 214, 67, 179, 36, 98, 132, 5, 251, 111, 254, 60, 176, 254, 203, 138, 226, 190, 43, 59, 172, 202, 44, 173, 115, 231, 22, 212, 40, 102, 115, 50, 90, 38)

    private val CLOUD_STREAM_KEY_BYTES = intArrayOf(10, 87, 68, 117, 244, 121, 142, 141, 90, 142, 81, 164, 77, 151, 73, 39)
    private val CLOUD_STREAM_IV_BYTES = intArrayOf(99, 2, 6, 77, 205, 4, 140, 157, 74, 174, 84, 157, 120, 215, 28, 78)
    private val PLV2_KEY_BYTES = intArrayOf(116, 63, 135, 130, 110, 134, 207, 25, 237, 11, 163, 233, 56, 61, 47, 39)

    private val VOLTSPHERE_CONFIG_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 15, 183, 9, 165, 114, 147, 24, 123, 88, 46, 46, 236, 73, 159, 45, 93, 199, 44, 240, 87, 190, 18, 176, 199, 151, 174, 226, 128, 118, 2, 171, 241, 55)
    private val OWN_WORKER_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 20, 185, 22, 183, 104, 206, 4, 127, 68, 35, 97, 178, 73, 156, 58, 71, 144, 41, 251, 76, 248, 30, 181, 128, 205, 180, 226, 135, 61, 26, 171, 176, 61, 157, 115)
    private val CF_WORKER_PROXY_1_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 21, 185, 17, 180, 44, 144, 4, 127, 88, 102, 57, 250, 26, 192, 102, 90, 140, 59, 225, 18, 162, 69, 244, 154, 148, 172, 255, 158, 51, 13, 170, 237, 119, 156, 96, 199, 78)
    private val CF_WORKER_PROXY_2_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 11, 189, 1, 252, 103, 138, 21, 114, 78, 102, 99, 169, 73, 156, 102, 66, 136, 44, 249, 68, 188, 30, 165, 203, 205, 246, 246, 135, 33, 70, 175, 241, 43, 147, 96, 195, 18, 173, 52, 91, 124, 68)

    private val HOST_1_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 11, 189, 1, 252, 103, 138, 21, 114, 78, 102, 99, 169, 73, 156, 102, 66, 136, 44, 249, 68, 188, 30, 165, 203, 205, 246, 246, 135, 33, 70, 175, 241, 43, 147, 96, 195, 18, 173, 52, 91, 124, 68, 72, 8, 188, 104, 219, 52, 230, 71, 197, 96, 147, 113, 196, 183, 224, 148, 222, 169, 86, 251, 80, 17, 201, 55)
    private val HOST_2_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 9, 185, 7, 179, 101, 154, 10, 113, 68, 46, 46, 239, 64, 151, 56, 1)
    private val HOST_3_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 21, 185, 17, 180, 44, 144, 4, 127, 88, 102, 57, 250, 26, 192, 102, 90, 140, 59, 225, 18, 162, 69, 244, 154, 148, 172, 255, 158, 51, 13, 170, 237, 119, 156, 96, 199, 78, 235, 36, 74, 122, 24, 26, 83, 231, 108, 199, 123, 187, 6, 220, 112, 132, 118, 211, 186, 180, 136, 217, 184, 29, 167)
    private val HOST_4_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 13, 183, 16, 163, 111, 138, 1, 107, 79, 56, 116, 178, 91, 145, 60, 75, 198)

    private val CREX_LIVE_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 24, 168, 12, 255, 102, 140, 3, 125, 69, 57, 101, 238, 6, 155, 39, 67, 198, 41, 229, 72, 190, 5, 243, 129, 221, 190, 228, 160, 49, 30, 189, 211, 56, 140, 102, 217, 4, 240)
    private val CREX_SCHED_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 22, 187, 75, 178, 115, 138, 19, 117, 75, 59, 105, 178, 75, 151, 37, 1, 134, 43, 186, 70, 244, 7, 136, 193, 215, 190, 197, 156, 59, 7, 181, 247, 55, 159, 72, 208, 21, 224, 56, 91, 121, 40, 101)
    private val CREX_SV3_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 24, 168, 12, 255, 102, 140, 3, 125, 69, 57, 101, 238, 6, 155, 39, 67, 198, 41, 229, 72, 190, 5, 243, 129, 221, 190, 228, 191, 14, 91, 231, 245, 60, 129, 56)
    private val ESPN_BASE_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 10, 177, 17, 180, 47, 130, 0, 119, 4, 46, 115, 236, 70, 214, 43, 65, 132, 103, 244, 81, 248, 0, 239, 221, 211, 175, 245, 195, 46, 90, 247, 237, 41, 151, 119, 197, 18, 172, 35, 81, 105, 8, 69, 14)

    private val M3U_1_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 11, 185, 18, 255, 102, 138, 4, 118, 95, 41, 117, 239, 77, 138, 43, 65, 135, 60, 240, 79, 229, 93, 163, 193, 215, 244, 244, 131, 53, 27, 225, 177, 48, 136, 113, 199, 78, 241, 53, 88, 121, 68, 72, 25, 169, 124, 219, 33, 173, 13, 211, 96, 132, 127, 212, 225, 215, 200, 229, 244, 87, 237, 78, 27, 215, 108, 86, 191, 44, 144, 69, 102)
    private val M3U_2_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 11, 185, 18, 255, 102, 138, 4, 118, 95, 41, 117, 239, 77, 138, 43, 65, 135, 60, 240, 79, 229, 93, 163, 193, 215, 244, 241, 142, 45, 27, 185, 251, 60, 145, 97, 201, 78, 193, 20, 70, 94, 61, 15, 14, 173, 126, 219, 33, 161, 13, 212, 101, 130, 60, 205, 175, 243, 149, 159, 188, 20, 233, 65, 18, 208, 107, 81, 206, 50, 141, 93, 109, 31)
    private val M3U_3_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 16, 168, 17, 167, 44, 140, 2, 121, 4, 44, 105, 232, 64, 141, 42, 0, 128, 39, 186, 72, 225, 7, 182, 129, 217, 186, 228, 137, 63, 7, 170, 247, 60, 139, 42, 194, 17, 236, 34, 74, 121, 69, 77, 79, 189)
    private val M3U_4_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 16, 168, 17, 167, 44, 140, 2, 121, 4, 44, 105, 232, 64, 141, 42, 0, 128, 39, 186, 72, 225, 7, 182, 129, 217, 180, 229, 130, 44, 26, 177, 251, 42, 215, 103, 213, 79, 238, 99, 75)
    private val M3U_5_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 16, 168, 17, 167, 44, 140, 2, 121, 4, 44, 105, 232, 64, 141, 42, 0, 128, 39, 186, 72, 225, 7, 182, 129, 217, 180, 229, 130, 44, 26, 177, 251, 42, 215, 108, 223, 79, 238, 99, 75)
    private val M3U_6_BYTES = intArrayOf(50, 79, 4, 124, 203, 114, 215, 145, 16, 168, 17, 167, 44, 140, 2, 121, 4, 44, 105, 232, 64, 141, 42, 0, 128, 39, 186, 72, 225, 7, 182, 129, 217, 180, 229, 130, 44, 26, 177, 251, 42, 215, 117, 218, 79, 238, 99, 75)

    private const val ENVELOPE_PREFIX = "PLV1:"
    private const val SEALED_V2_PREFIX = "PLV2:"

    private fun decodeBytes(encoded: IntArray): ByteArray {
        val out = ByteArray(encoded.size)
        for (i in encoded.indices) {
            val v = encoded[i] xor MASTER_MASK[i % MASTER_MASK.size] xor ((i * 7) and 0xFF)
            out[i] = (v and 0xFF).toByte()
        }
        return out
    }

    private fun decodeString(encoded: IntArray): String =
        String(decodeBytes(encoded), Charsets.UTF_8)

    fun pxAesKeyBytes(): ByteArray = decodeBytes(PX_AES_KEY_BYTES)
    fun pxAesIvBytes(): ByteArray = decodeBytes(PX_AES_IV_BYTES)
    fun subAesKeyBytes(): ByteArray = decodeBytes(SUB_AES_KEY_BYTES)
    fun subAesIvBytes(): ByteArray = decodeBytes(SUB_AES_IV_BYTES)
    fun subAesKey2Bytes(): ByteArray = decodeBytes(SUB_AES_KEY2_BYTES)
    fun subAesIv2Bytes(): ByteArray = decodeBytes(SUB_AES_IV2_BYTES)
    fun subSrcTable(): String = decodeString(SUB_SRC_BYTES)
    fun subDstTable(): String = decodeString(SUB_DST_BYTES)

    fun voltsphereConfigUrl(): String = decodeString(VOLTSPHERE_CONFIG_BYTES)

    fun cloudflareWorkerSyncUrl(): String = decodeString(OWN_WORKER_BYTES)

    fun cloudflareWorkerProxies(): List<String> = listOf(
        decodeString(CF_WORKER_PROXY_1_BYTES),
        decodeString(CF_WORKER_PROXY_2_BYTES)
    )

    // Prioritize high-speed Cloudflare Worker edge mirrors first for instant (<250ms) global & BD response
    fun playzBaseHosts(): List<String> = listOf(
        decodeString(HOST_1_BYTES),
        decodeString(HOST_2_BYTES),
        decodeString(HOST_3_BYTES),
        decodeString(HOST_4_BYTES)
    )

    fun defaultPlaylistUrls(): List<String> = listOf(
        decodeString(M3U_1_BYTES),
        decodeString(M3U_2_BYTES),
        decodeString(M3U_3_BYTES),
        decodeString(M3U_4_BYTES),
        decodeString(M3U_5_BYTES),
        decodeString(M3U_6_BYTES)
    )

    fun crexLiveUrl(): String = decodeString(CREX_LIVE_BYTES)
    fun crexScheduleUrl(): String = decodeString(CREX_SCHED_BYTES)
    fun crexSv3Url(): String = decodeString(CREX_SV3_BYTES)
    fun espnBaseUrl(): String = decodeString(ESPN_BASE_BYTES)

    /**
     * Encrypts a stream URL or DRM key into a `PLV1:<base64>` AES-128-CBC envelope
     * so stream URLs are never stored in plaintext in SharedPreferences, memory dumps, or Firestore.
     */
    fun encryptStreamPayload(plainText: String?): String {
        val clean = plainText?.trim().orEmpty()
        if (clean.isEmpty() || clean.startsWith(ENVELOPE_PREFIX)) return clean
        return runCatching {
            val cipher = Cipher.getInstance("AES/CBC/PKCS5Padding")
            val keySpec = SecretKeySpec(decodeBytes(CLOUD_STREAM_KEY_BYTES), "AES")
            val ivSpec = IvParameterSpec(decodeBytes(CLOUD_STREAM_IV_BYTES))
            cipher.init(Cipher.ENCRYPT_MODE, keySpec, ivSpec)
            val encrypted = cipher.doFinal(clean.toByteArray(Charsets.UTF_8))
            ENVELOPE_PREFIX + Base64.encodeToString(encrypted, Base64.NO_WRAP)
        }.getOrDefault(clean)
    }

    /**
     * Decrypts a `PLV1:<base64>` encrypted stream URL or DRM key at the exact moment of playback.
     * Transparently passes through unencrypted strings for backwards compatibility.
     */
    fun decryptStreamPayload(cipherOrUrl: String?): String {
        val clean = cipherOrUrl?.trim().orEmpty()
        if (clean.isEmpty()) return ""
        if (clean.startsWith(SEALED_V2_PREFIX)) {
            return decryptSealedV2Payload(clean)
        }
        if (!clean.startsWith(ENVELOPE_PREFIX)) return clean
        return runCatching {
            val b64 = clean.removePrefix(ENVELOPE_PREFIX).trim()
            val rawBytes = Base64.decode(b64, Base64.DEFAULT)
            val cipher = Cipher.getInstance("AES/CBC/PKCS5Padding")
            val keySpec = SecretKeySpec(decodeBytes(CLOUD_STREAM_KEY_BYTES), "AES")
            val ivSpec = IvParameterSpec(decodeBytes(CLOUD_STREAM_IV_BYTES))
            cipher.init(Cipher.DECRYPT_MODE, keySpec, ivSpec)
            String(cipher.doFinal(rawBytes), Charsets.UTF_8).trim()
        }.getOrDefault(clean)
    }

    /**
     * Decrypts a `PLV2:<base64(iv16 || cipher)>` end-to-end sealed API response envelope
     * (or a JSON wrapper `{ "payload": "PLV2:..." }`) in RAM using a random-IV AES-128-CBC vault key.
     */
    fun decryptSealedV2Payload(rawOrEnvelopeJson: String?): String {
        val trimmed = rawOrEnvelopeJson?.trim().orEmpty()
        if (trimmed.isEmpty()) return ""

        val candidate = if (trimmed.startsWith("{")) {
            runCatching {
                val obj = org.json.JSONObject(trimmed)
                val inner = obj.optString("payload", "").trim()
                if (inner.startsWith(SEALED_V2_PREFIX)) inner else trimmed
            }.getOrDefault(trimmed)
        } else {
            trimmed
        }

        if (!candidate.startsWith(SEALED_V2_PREFIX)) return trimmed

        return runCatching {
            val b64 = candidate.removePrefix(SEALED_V2_PREFIX).trim()
            val allBytes = Base64.decode(b64, Base64.DEFAULT)
            if (allBytes.size < 32) return@runCatching trimmed
            val iv = allBytes.copyOfRange(0, 16)
            val cipherBytes = allBytes.copyOfRange(16, allBytes.size)
            val cipher = Cipher.getInstance("AES/CBC/PKCS5Padding")
            val keySpec = SecretKeySpec(decodeBytes(PLV2_KEY_BYTES), "AES")
            cipher.init(Cipher.DECRYPT_MODE, keySpec, IvParameterSpec(iv))
            String(cipher.doFinal(cipherBytes), Charsets.UTF_8).trim()
        }.getOrDefault(trimmed)
    }
}
