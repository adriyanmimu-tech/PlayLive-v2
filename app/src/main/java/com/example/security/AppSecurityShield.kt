package com.example.security

import android.content.Context
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Debug
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import java.io.BufferedReader
import java.io.File
import java.io.FileReader
import java.io.IOException
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.Proxy
import java.net.ProxySelector
import java.net.Socket
import java.net.SocketAddress
import java.net.URI
import java.security.KeyStore
import java.security.cert.X509Certificate
import java.util.Collections
import java.util.Locale

data class SecurityThreatReport(
    val isThreatDetected: Boolean = false,
    val title: String = "",
    val detailMessage: String = "",
    val detectedTools: List<String> = emptyList()
)

/**
 * PlayLive Multi-Layer Runtime Anti-Sniffer, Anti-Proxy, Anti-MITM & Anti-Hook Shield.
 *
 * Protects all API endpoints, Firebase data, and live `.m3u8`/`.mpd` streams from:
 *  - Network capture apps (HttpCanary, Reqable, PCAPdroid, Packet Capture, SSL Capture, HttpCatcher, Charles, Fiddler, Burp, Proxyman, Drony)
 *  - System HTTP/HTTPS/SOCKS Proxy interception (enforces `Proxy.NO_PROXY` across all OkHttpClients)
 *  - User-installed MITM SSL certificates (`AndroidCAStore` user cert inspection)
 *  - Dynamic instrumentation & hooking frameworks (Frida, Xposed, LSPosed, Cydia Substrate, JDWP Debugger)
 */
object AppSecurityShield {

    private val _threatState = MutableStateFlow(SecurityThreatReport())
    val threatState: StateFlow<SecurityThreatReport> = _threatState.asStateFlow()

    @Volatile
    var isCaptureThreatActive: Boolean = false
        private set

    // Known Packet Capture / MITM Sniffer / API Interceptor packages
    private val SNIFFER_PACKAGES = mapOf(
        "com.guoshi.httpcanary" to "HttpCanary Packet Sniffer",
        "com.guoshi.httpcanary.premium" to "HttpCanary Premium",
        "com.reqable.android" to "Reqable API Sniffer",
        "com.emanuelef.remote_capture" to "PCAPdroid Network Capture",
        "app.greyshirts.sslcapture" to "SSL Packet Capture",
        "jp.co.taosoftware.android.packetcapture" to "Packet Capture",
        "com.minhui.networkcapture" to "Network Capture",
        "com.minhui.networkcapture.pro" to "Network Capture Pro",
        "com.egern" to "Egern Proxy Sniffer",
        "com.lotus.httpcatcher" to "HttpCatcher",
        "com.xk72.charles" to "Charles Proxy",
        "com.proxyman.android" to "Proxyman MITM",
        "org.sandrob.drony" to "Drony Proxy",
        "com.evbadroid.proxymon" to "ProxyMon",
        "com.evbadroid.wirhark" to "Wireshark Android",
        "de.robv.android.xposed.installer" to "Xposed Framework",
        "org.lsposed.manager" to "LSPosed Hook Manager",
        "re.frida.server" to "Frida Instrumentation"
    )

    /**
     * Strict ProxySelector that refuses all system HTTP/HTTPS/SOCKS proxies and forces direct socket connections.
     */
    val NO_PROXY_SELECTOR: ProxySelector = object : ProxySelector() {
        override fun select(uri: URI?): List<Proxy> = listOf(Proxy.NO_PROXY)
        override fun connectFailed(uri: URI?, sa: SocketAddress?, ioe: IOException?) = Unit
    }

    /**
     * Hardens any OkHttpClient.Builder against proxy interception and blocks traffic when a sniffer is active.
     */
    fun configureSecureOkHttp(builder: OkHttpClient.Builder): OkHttpClient.Builder {
        return builder
            .proxy(Proxy.NO_PROXY)
            .proxySelector(NO_PROXY_SELECTOR)
            .addInterceptor(Interceptor { chain ->
                if (isCaptureThreatActive) {
                    throw IOException("PlayLive Security Shield: Network request blocked due to active packet sniffer or proxy.")
                }
                chain.proceed(chain.request())
            })
    }

    /**
     * Runs the security audit off the UI thread so package queries, `/proc` scans, and loopback
     * checks never block frame rendering.
     */
    suspend fun inspectEnvironmentAsync(context: Context): SecurityThreatReport =
        withContext(Dispatchers.IO) {
            inspectEnvironment(context)
        }

    /**
     * Performs a security audit of the device environment.
     */
    fun inspectEnvironment(context: Context): SecurityThreatReport {
        val detectedReasons = mutableListOf<String>()

        // 1. Check active System HTTP / HTTPS / SOCKS Proxy properties
        val proxyHost = System.getProperty("http.proxyHost").orEmpty()
            .ifBlank { System.getProperty("https.proxyHost").orEmpty() }
            .ifBlank { System.getProperty("socksProxyHost").orEmpty() }
        val proxyPort = System.getProperty("http.proxyPort").orEmpty()
            .ifBlank { System.getProperty("https.proxyPort").orEmpty() }
        if (proxyHost.isNotBlank() &&
            !proxyHost.equals("localhost", ignoreCase = true) &&
            proxyHost != "127.0.0.1"
        ) {
            detectedReasons.add("Active System Proxy ($proxyHost:${proxyPort.ifBlank { "8080" }})")
        }

        // 2. Check ConnectivityManager default proxy
        runCatching {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val defaultProxy = cm?.defaultProxy
            val host = defaultProxy?.host.orEmpty()
            if (host.isNotBlank() && !host.equals("localhost", ignoreCase = true) && host != "127.0.0.1") {
                detectedReasons.add("Network MITM Proxy ($host:${defaultProxy?.port})")
            }
        }

        // 3. Check for actively capturing Packet Sniffer VPNs & MITM User Root CAs
        // (Merely having an app installed without an active capture VPN/MITM CA does not lock out users.)
        val installedSniffers = detectInstalledSnifferApps(context)
        val vpnActive = isVpnCaptureInterfaceActive(context)

        if (installedSniffers.isNotEmpty() && vpnActive) {
            detectedReasons.add("Active Packet Capture VPN (${installedSniffers.joinToString(", ")})")
        }
        if (hasSuspiciousMitmUserCertificate(vpnActive = vpnActive)) {
            detectedReasons.add("MITM Root Certificate Installed")
        }

        // 4. Check for Frida / Xposed runtime memory hooks
        if (isFridaOrXposedHookActive()) {
            detectedReasons.add("Runtime Hooking Tool (Frida / Xposed)")
        }

        val isThreat = detectedReasons.isNotEmpty()
        isCaptureThreatActive = isThreat

        val report = if (isThreat) {
            SecurityThreatReport(
                isThreatDetected = true,
                title = "Security Alert: Capture Tool Detected",
                detailMessage = "অ্যাপের API এবং লাইভ স্ট্রিমিং সুরক্ষিত রাখতে আপনার ফোনে থাকা Network Capture / Sniffer / Proxy অ্যাপ বন্ধ করুন অথবা আনইনস্টল করুন।",
                detectedTools = detectedReasons
            )
        } else {
            SecurityThreatReport(isThreatDetected = false)
        }
        _threatState.value = report
        return report
    }

    private fun detectInstalledSnifferApps(context: Context): List<String> {
        val pm = context.packageManager
        val found = mutableListOf<String>()
        for ((pkg, label) in SNIFFER_PACKAGES) {
            val isInstalled = try {
                pm.getPackageInfo(pkg, 0)
                true
            } catch (_: PackageManager.NameNotFoundException) {
                false
            } catch (_: Throwable) {
                false
            }
            if (isInstalled) {
                found.add(label)
            }
        }
        return found
    }

    private fun isVpnCaptureInterfaceActive(context: Context): Boolean {
        return try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val activeNet = cm?.activeNetwork
            val caps = if (activeNet != null) cm.getNetworkCapabilities(activeNet) else null
            if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
                return true
            }
            val interfaces = NetworkInterface.getNetworkInterfaces() ?: return false
            for (ni in Collections.list(interfaces)) {
                if (!ni.isUp) continue
                val name = ni.name.lowercase(Locale.US)
                if (name.startsWith("tun") || name.startsWith("ppp") || name.startsWith("tap")) {
                    return true
                }
            }
            false
        } catch (_: Throwable) {
            false
        }
    }

    private fun hasSuspiciousMitmUserCertificate(vpnActive: Boolean): Boolean {
        return try {
            val ks = KeyStore.getInstance("AndroidCAStore")
            ks.load(null, null)
            val aliases = ks.aliases()
            while (aliases.hasMoreElements()) {
                val alias = aliases.nextElement()
                if (alias.startsWith("user:")) {
                    val cert = ks.getCertificate(alias) as? X509Certificate ?: continue
                    val subject = cert.subjectDN?.name?.lowercase(Locale.US).orEmpty()
                    val issuer = cert.issuerDN?.name?.lowercase(Locale.US).orEmpty()
                    val combined = "$subject $issuer"
                    if (combined.contains("httpcanary") ||
                        combined.contains("reqable") ||
                        combined.contains("pcapdroid") ||
                        combined.contains("charles") ||
                        combined.contains("fiddler") ||
                        combined.contains("mitmproxy") ||
                        combined.contains("burp") ||
                        combined.contains("portswigger") ||
                        combined.contains("proxyman") ||
                        combined.contains("packet capture") ||
                        combined.contains("egern") ||
                        combined.contains("adguard")
                    ) {
                        return true
                    }
                    // Any user-installed root CA combined with an active VPN is a strong MITM sniffer indicator
                    if (vpnActive) return true
                }
            }
            false
        } catch (_: Throwable) {
            false
        }
    }

    private fun isFridaOrXposedHookActive(): Boolean {
        // 1. Check /proc/self/maps for injected hooking libraries
        try {
            val mapsFile = File("/proc/self/maps")
            if (mapsFile.exists()) {
                BufferedReader(FileReader(mapsFile)).use { reader ->
                    var line: String?
                    while (reader.readLine().also { line = it } != null) {
                        val lower = line!!.lowercase(Locale.US)
                        if (lower.contains("frida") ||
                            lower.contains("xposedbridge") ||
                            lower.contains("xposed") ||
                            lower.contains("lsposed") ||
                            lower.contains("substrate") ||
                            lower.contains("libgadget.so")
                        ) {
                            return true
                        }
                    }
                }
            }
        } catch (_: Throwable) {
        }

        // 2. Check TracerPid in /proc/self/status
        try {
            val statusFile = File("/proc/self/status")
            if (statusFile.exists()) {
                BufferedReader(FileReader(statusFile)).use { reader ->
                    var line: String?
                    while (reader.readLine().also { line = it } != null) {
                        val l = line!!
                        if (l.startsWith("TracerPid:")) {
                            val pid = l.substringAfter("TracerPid:").trim().toIntOrNull() ?: 0
                            if (pid > 0) return true
                            break
                        }
                    }
                }
            }
        } catch (_: Throwable) {
        }

        // 3. Check default Frida server port 27042 on loopback
        try {
            Socket().use { socket ->
                socket.connect(InetSocketAddress("127.0.0.1", 27042), 60)
                return true
            }
        } catch (_: Throwable) {
        }

        return false
    }
}
