package com.example

import android.app.DownloadManager
import android.app.PictureInPictureParams
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.util.Rational
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import java.io.File
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.Coil
import coil.ImageLoader
import coil.disk.DiskCache
import coil.memory.MemoryCache
import coil.request.CachePolicy
import com.example.data.model.*
import com.example.data.repository.SportsStreamRepository
import com.example.player.ExoPlayerManager
import com.example.security.SecurityVault
import com.example.ui.auth.authStateFlow
import com.example.ui.auth.signInWithGoogleInteractive
import com.example.ui.auth.trySilentGoogleSignIn
import com.example.ui.components.*
import com.example.ui.screens.*
import com.example.ui.theme.CyanAccent
import com.example.ui.theme.GoldYellow
import com.example.ui.theme.MyApplicationTheme
import com.example.ui.theme.TextPrimary
import com.example.ui.theme.TextSecondary
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext

enum class AppScreen {
    SPLASH,
    MAIN_TABS,
    PLAYER
}

class MainActivity : ComponentActivity() {

    private lateinit var repository: SportsStreamRepository
    private lateinit var playerManager: ExoPlayerManager
    private val isInPipModeFlow = kotlinx.coroutines.flow.MutableStateFlow(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        // Configure lightweight, high-speed image caching for team shields & tournament logos
        Coil.setImageLoader(
            ImageLoader.Builder(applicationContext)
                .crossfade(true)
                .allowHardware(true)
                .memoryCachePolicy(CachePolicy.ENABLED)
                .diskCachePolicy(CachePolicy.ENABLED)
                .memoryCache {
                    MemoryCache.Builder(applicationContext)
                        .maxSizePercent(0.18)
                        .build()
                }
                .diskCache {
                    DiskCache.Builder()
                        .directory(applicationContext.cacheDir.resolve("team_logos_cache"))
                        .maxSizeBytes(24L * 1024L * 1024L)
                        .build()
                }
                .build()
        )

        repository = SportsStreamRepository(applicationContext)
        playerManager = ExoPlayerManager(applicationContext)

        setContent {
            val isInPipMode by isInPipModeFlow.collectAsState()
            MyApplicationTheme {
                FootballLiveTvApp(
                    repository = repository,
                    playerManager = playerManager,
                    isInPipMode = isInPipMode,
                    onEnterPiP = { triggerPictureInPicture() }
                )
            }
        }
    }

    override fun onPictureInPictureModeChanged(
        isInPictureInPictureMode: Boolean,
        newConfig: android.content.res.Configuration
    ) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        isInPipModeFlow.value = isInPictureInPictureMode
    }

    override fun onResume() {
        super.onResume()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            isInPipModeFlow.value = isInPictureInPictureMode
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        val pipAllowed = if (::repository.isInitialized) repository.config.value.pipEnabled else true
        if (pipAllowed && ::playerManager.isInitialized && playerManager.isPlaying.value) {
            triggerPictureInPicture()
        }
    }

    private fun triggerPictureInPicture() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                isInPipModeFlow.value = true
                val params = PictureInPictureParams.Builder()
                    .setAspectRatio(Rational(16, 9))
                    .build()
                val entered = enterPictureInPictureMode(params)
                if (!entered) {
                    isInPipModeFlow.value = false
                }
            } catch (e: Exception) {
                isInPipModeFlow.value = false
                e.printStackTrace()
            }
        }
    }

    override fun onStop() {
        super.onStop()
        val inPip = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) isInPictureInPictureMode else false
        if (!inPip && ::playerManager.isInitialized) {
            playerManager.pause()
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        if (::playerManager.isInitialized) {
            playerManager.release()
        }
    }
}

@Composable
fun FootballLiveTvApp(
    repository: SportsStreamRepository,
    playerManager: ExoPlayerManager,
    isInPipMode: Boolean = false,
    onEnterPiP: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val coroutineScope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }

    val authFlow = remember(context) {
        if (com.example.ui.auth.isFirebaseReady(context)) {
            runCatching { Firebase.auth.authStateFlow() }.getOrElse { kotlinx.coroutines.flow.flowOf(null) }
        } else {
            kotlinx.coroutines.flow.flowOf(null)
        }
    }
    val initialUser = remember(context) {
        if (com.example.ui.auth.isFirebaseReady(context)) {
            runCatching { Firebase.auth.currentUser }.getOrNull()
        } else {
            null
        }
    }
    val currentUser by authFlow.collectAsState(initial = initialUser)
    var isAuthLoading by remember { mutableStateOf(false) }
    var authErrorMessage by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) {
        runCatching { repository.startPublicCatalogSync() }
        trySilentGoogleSignIn(context)
    }

    LaunchedEffect(currentUser?.uid) {
        val uid = currentUser?.uid
        if (uid != null) {
            runCatching { repository.startCloudSyncForUser(uid) }
        } else {
            runCatching { repository.stopCloudSync() }
            runCatching { repository.startPublicCatalogSync() }
        }
    }

    val matches by repository.matches.collectAsState()
    val crexState by repository.crexDashboardState.collectAsState()
    val channels by repository.channels.collectAsState()
    val categories by repository.categories.collectAsState()
    val highlights by repository.highlights.collectAsState()
    val config by repository.config.collectAsState()

    var currentScreen by remember { mutableStateOf(AppScreen.MAIN_TABS) }
    var selectedTab by remember { mutableStateOf(NavTab.LIVE_EVENTS) }
    var securityThreatReport by remember {
        mutableStateOf(com.example.security.SecurityThreatReport())
    }

    // Run anti-sniffer / anti-proxy / anti-hook shield off the UI thread when enabled remotely
    LaunchedEffect(config.securityShieldEnabled) {
        if (!config.securityShieldEnabled) {
            securityThreatReport = com.example.security.SecurityThreatReport()
        } else {
            val report = com.example.security.AppSecurityShield.inspectEnvironmentAsync(context)
            securityThreatReport = report
            if (report.isThreatDetected) {
                playerManager.stopAndClear()
            }
        }
    }

    LaunchedEffect(config.liveTargetOffsetMs) {
        playerManager.updateRemoteLiveTargetOffsetMs(config.liveTargetOffsetMs)
    }

    DisposableEffect(lifecycleOwner, config.securityShieldEnabled) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME || event == Lifecycle.Event.ON_START) {
                coroutineScope.launch {
                    if (!config.securityShieldEnabled) {
                        securityThreatReport = com.example.security.SecurityThreatReport()
                    } else {
                        val report = com.example.security.AppSecurityShield.inspectEnvironmentAsync(context)
                        securityThreatReport = report
                        if (report.isThreatDetected) {
                            playerManager.stopAndClear()
                        }
                    }
                }
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
        }
    }

    // Active playback target
    var activeMatch by remember { mutableStateOf<LiveMatch?>(null) }
    var activeChannelTitle by remember { mutableStateOf<String?>(null) }
    var activeStreams by remember { mutableStateOf<List<StreamSource>>(emptyList()) }

    // Filter states
    var selectedSport by remember { mutableStateOf(SportType.ALL) }
    var selectedStatus by remember { mutableStateOf<MatchStatus?>(null) }
    var selectedChannelCategory by remember { mutableStateOf("All") }
    var searchQuery by remember { mutableStateOf("") }
    var isSearching by remember { mutableStateOf(false) }

    // Dialog states
    var showStreamPickerModal by remember { mutableStateOf(false) }
    var streamPickerMatch by remember { mutableStateOf<LiveMatch?>(null) }
    var streamPickerChannel by remember { mutableStateOf<SportsChannel?>(null) }
    var streamPickerHighlight by remember { mutableStateOf<HighlightItem?>(null) }
    var resolvedHighlightStreams by remember { mutableStateOf<List<StreamSource>>(emptyList()) }
    var isResolvingMatchStreams by remember { mutableStateOf(false) }
    var showAnnouncementBanner by remember { mutableStateOf(true) }
    var showTelegramDialog by remember { mutableStateOf(false) }
    var showUpdateDialog by remember { mutableStateOf(false) }
    var dismissedUpdateVersion by remember { mutableStateOf("") }

    val activeThemeColor = remember(config.accentTheme) {
        when (config.accentTheme.uppercase()) {
            "GOLD_VIP" -> GoldYellow
            "CRICKET_GREEN" -> Color(0xFF22C55E)
            "FOOTBALL_RED" -> Color(0xFFF43F5E)
            else -> CyanAccent
        }
    }

    val effectiveUpdateUrl = remember(config.activeClientLicenseKey, config.clientUpdateDownloadUrl, config.updateDownloadUrl) {
        if (config.activeClientLicenseKey.isNotBlank() && config.clientUpdateDownloadUrl.isNotBlank()) {
            config.clientUpdateDownloadUrl
        } else {
            config.updateDownloadUrl
        }
    }

    val hasUpdateAvailable = remember(config.latestVersion, effectiveUpdateUrl) {
        val targetVer = config.latestVersion.trim().removePrefix("v").removePrefix("V")
        val installedVer = AppConfig.INSTALLED_APP_VERSION.trim().removePrefix("v").removePrefix("V")
        fun parseVer(v: String): List<Int> = v.split(".").map { it.takeWhile(Char::isDigit).toIntOrNull() ?: 0 }
        val isNewer = if (targetVer.isBlank() || targetVer == installedVer) {
            false
        } else {
            val t = parseVer(targetVer)
            val c = parseVer(installedVer)
            val maxLen = maxOf(t.size, c.size)
            var newer = false
            for (i in 0 until maxLen) {
                val tv = t.getOrElse(i) { 0 }
                val cv = c.getOrElse(i) { 0 }
                if (tv > cv) { newer = true; break }
                if (tv < cv) { newer = false; break }
            }
            newer
        }
        isNewer && effectiveUpdateUrl.isNotBlank()
    }

    LaunchedEffect(hasUpdateAvailable, config.latestVersion, config.forceUpdate) {
        if (hasUpdateAvailable && (config.forceUpdate || dismissedUpdateVersion != config.latestVersion)) {
            showUpdateDialog = true
        }
    }

    val isPlayerPlaying by playerManager.isPlaying.collectAsState()
    val currentStream by playerManager.currentStream.collectAsState()

    fun openMatchModal(match: LiveMatch) {
        streamPickerMatch = match
        streamPickerChannel = null
        streamPickerHighlight = null
        showStreamPickerModal = true
        val initialStreams = match.publicEnabledStreams()
        isResolvingMatchStreams = initialStreams.isEmpty()
        if (initialStreams.isNotEmpty()) {
            playerManager.preWarmStreams(initialStreams)
        }
        coroutineScope.launch {
            val resolved = repository.resolveMatchStreamsOnDemand(match.id)
            if (resolved != null) {
                playerManager.preWarmStreams(resolved.publicEnabledStreams())
                if (streamPickerMatch?.id == match.id) {
                    streamPickerMatch = resolved
                }
            }
            if (streamPickerMatch?.id == match.id) {
                isResolvingMatchStreams = false
            }
        }
        if (match.sport == SportType.CRICKET) {
            coroutineScope.launch {
                repository.loadMatchDetailOnDemand(match.id, force = false)
            }
        }
    }

    fun startPlaying(match: LiveMatch?, title: String?, streams: List<StreamSource>) {
        if (config.securityShieldEnabled && com.example.security.AppSecurityShield.isCaptureThreatActive) {
            playerManager.stopAndClear()
            return
        }
        if (config.securityShieldEnabled) {
            coroutineScope.launch {
                val check = com.example.security.AppSecurityShield.inspectEnvironmentAsync(context)
                securityThreatReport = check
                if (check.isThreatDetected) {
                    playerManager.stopAndClear()
                }
            }
        }
        val nonPointerStreams = streams.filter { s ->
            val cleanUrl = com.example.security.SecurityVault.decryptStreamPayload(s.url)
                .substringBefore("|")
                .trim()
            s.isEnabled &&
                cleanUrl.isNotBlank() &&
                !cleanUrl.endsWith(".txt", ignoreCase = true) &&
                !cleanUrl.contains("workers.dev/?q=", ignoreCase = true)
        }
        val orderedStreams = nonPointerStreams.mapIndexed { idx, s ->
            s.copy(isDefault = idx == 0)
        }
        // Always stop & clear any previously playing stream before switching to a new match/channel
        playerManager.stopAndClear()
        activeMatch = match
        activeChannelTitle = title
        activeStreams = orderedStreams
        playerManager.setFallbackCandidates(activeStreams, config.forceLowQuality)
        if (orderedStreams.isNotEmpty()) {
            playerManager.playStream(orderedStreams.first(), config.forceLowQuality)
        } else if (match == null) {
            playerManager.setPlaybackError("No playable stream server available right now. Please try another channel.")
        }
        if (match != null) {
            val initiallySelectedId = orderedStreams.firstOrNull()?.id
            coroutineScope.launch {
                val resolved = repository.resolveMatchStreamsOnDemand(match.id)
                if (resolved != null && activeMatch?.id == match.id) {
                    activeMatch = resolved
                    val resolvedList = resolved.publicEnabledStreams()
                    if (resolvedList.isNotEmpty()) {
                        val reordered = if (initiallySelectedId != null) {
                            val chosen = resolvedList.find { it.id == initiallySelectedId }
                            if (chosen != null) {
                                listOf(chosen.copy(isDefault = true)) +
                                    resolvedList.filter { it.id != initiallySelectedId }.map { it.copy(isDefault = false) }
                            } else {
                                resolvedList
                            }
                        } else {
                            resolvedList
                        }
                        activeStreams = reordered
                        playerManager.setFallbackCandidates(reordered, config.forceLowQuality)
                        if (orderedStreams.isEmpty()) {
                            playerManager.playStream(reordered.first(), config.forceLowQuality)
                        }
                    } else if (orderedStreams.isEmpty()) {
                        playerManager.setPlaybackError("No active stream server found for this match yet. Please check back near kickoff.")
                    }
                } else if (orderedStreams.isEmpty() && activeMatch?.id == match.id) {
                    playerManager.setPlaybackError("No active stream server found for this match yet.")
                }
            }
            if (match.sport == SportType.CRICKET) {
                coroutineScope.launch {
                    repository.loadMatchDetailOnDemand(match.id, force = false)
                }
            }
        }
        currentScreen = AppScreen.PLAYER
    }

    fun openHighlightModal(highlight: HighlightItem) {
        streamPickerHighlight = highlight
        streamPickerMatch = null
        streamPickerChannel = null
        resolvedHighlightStreams = emptyList()
        isResolvingMatchStreams = true
        showStreamPickerModal = true
        coroutineScope.launch {
            val resolved = repository.resolveHighlightStreamsOnDemand(highlight)
            playerManager.preWarmStreams(resolved)
            if (streamPickerHighlight?.id == highlight.id) {
                resolvedHighlightStreams = resolved
                isResolvingMatchStreams = false
                // If there is exactly 1 highlight stream, launch the player immediately for instant playback
                if (resolved.size == 1) {
                    showStreamPickerModal = false
                    streamPickerHighlight = null
                    startPlaying(null, highlight.title, resolved)
                }
            }
        }
    }

    // Auto-sync activeMatch, activeStreams, and streamPickerMatch when live playlists & match broadcasts refresh
    LaunchedEffect(matches) {
        activeMatch?.let { currentActive ->
            matches.find { it.id == currentActive.id }?.let { updated ->
                activeMatch = updated
                val updatedStreams = updated.publicEnabledStreams()
                if (updatedStreams.isNotEmpty()) {
                    activeStreams = updatedStreams
                    playerManager.setFallbackCandidates(updatedStreams, config.forceLowQuality)
                }
            }
        }
        streamPickerMatch?.let { currentModalMatch ->
            matches.find { it.id == currentModalMatch.id }?.let { updated ->
                streamPickerMatch = updated
            }
        }
    }

    // 1. Auto-refresh Football (ESPN) & Cricket (CREX Live/Upcoming/Finished) + Auto-Playlist Matcher
    // ONLY while on MAIN_TABS (pauses background network polling during active video playback so 100% of bandwidth goes to ExoPlayer).
    LaunchedEffect(
        lifecycleOwner,
        currentScreen,
        isInPipMode,
        config.autoRefreshIntervalSec,
        config.footballSyncEnabled,
        config.cricketSyncEnabled,
        config.enabledFootballLeagues
    ) {
        lifecycleOwner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                if (currentScreen != AppScreen.PLAYER && !isInPipMode) {
                    runCatching { repository.refreshLiveMatches(force = false) }
                }
                val intervalMs = config.autoRefreshIntervalSec.coerceIn(15, 120) * 1000L
                delay(intervalMs)
            }
        }
    }

    // 2. Refresh when status filter is explicitly toggled to FINISHED
    LaunchedEffect(selectedStatus) {
        if (selectedStatus == MatchStatus.FINISHED) {
            runCatching { repository.refreshFinishedMatches(force = false) }
        }
    }

    // Block all UI & stream access if a packet sniffer, proxy, MITM certificate, or hook tool is active
    if (config.securityShieldEnabled && securityThreatReport.isThreatDetected) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black)
                .padding(24.dp),
            contentAlignment = Alignment.Center
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(24.dp))
                    .background(Color.White.copy(alpha = 0.06f))
                    .border(1.dp, Color(0xFFFF2E54).copy(alpha = 0.6f), RoundedCornerShape(24.dp))
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Icon(
                    imageVector = Icons.Default.Lock,
                    contentDescription = "Security Shield",
                    tint = Color(0xFFFF2E54),
                    modifier = Modifier.size(52.dp)
                )
                Spacer(modifier = Modifier.height(14.dp))
                Text(
                    text = securityThreatReport.title.ifBlank { "PLAYLIVE SECURITY SHIELD" },
                    color = Color.White,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.ExtraBold
                )
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = securityThreatReport.detailMessage,
                    color = TextSecondary,
                    fontSize = 13.sp,
                    lineHeight = 19.sp
                )
                Spacer(modifier = Modifier.height(20.dp))
                Button(
                    onClick = {
                        coroutineScope.launch {
                            securityThreatReport = com.example.security.AppSecurityShield.inspectEnvironmentAsync(context)
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = CyanAccent, contentColor = Color.Black),
                    shape = RoundedCornerShape(50)
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Re-Scan Device Security", fontWeight = FontWeight.Bold)
                }
            }
        }
        return
    }

    // Remote Online Maintenance Mode (Controlled live from Admin Panel without rebuilding APK)
    if (config.maintenanceMode) {
        LaunchedEffect(Unit) {
            playerManager.stopAndClear()
        }
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black)
                .padding(24.dp),
            contentAlignment = Alignment.Center
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(24.dp))
                    .background(Color.White.copy(alpha = 0.06f))
                    .border(1.dp, CyanAccent.copy(alpha = 0.65f), RoundedCornerShape(24.dp))
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Icon(
                    imageVector = Icons.Default.Refresh,
                    contentDescription = "Server Maintenance",
                    tint = CyanAccent,
                    modifier = Modifier.size(52.dp)
                )
                Spacer(modifier = Modifier.height(14.dp))
                Text(
                    text = "SERVER MAINTENANCE",
                    color = Color.White,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.ExtraBold
                )
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = config.maintenanceMessage.ifBlank {
                        "সার্ভার আপগ্রেডের কাজ চলছে। কিছুক্ষণ পর আবার চেষ্টা করুন।"
                    },
                    color = TextSecondary,
                    fontSize = 13.sp,
                    lineHeight = 19.sp
                )
                Spacer(modifier = Modifier.height(20.dp))
                Button(
                    onClick = {
                        coroutineScope.launch {
                            runCatching { repository.syncFromRemoteFeed() }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = CyanAccent, contentColor = Color.Black),
                    shape = RoundedCornerShape(50)
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Check Again", fontWeight = FontWeight.Bold)
                }
            }
        }
        return
    }

    // Real-Time Commercial API License Kill-Switch (Blocks Client APK if Admin suspends or expires their API Key)
    if (config.clientLicenseSuspended) {
        LaunchedEffect(Unit) {
            playerManager.stopAndClear()
        }
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black)
                .padding(24.dp),
            contentAlignment = Alignment.Center
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(24.dp))
                    .background(Color.White.copy(alpha = 0.06f))
                    .border(1.dp, GoldYellow.copy(alpha = 0.7f), RoundedCornerShape(24.dp))
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Icon(
                    imageVector = Icons.Default.Lock,
                    contentDescription = "API License Locked",
                    tint = GoldYellow,
                    modifier = Modifier.size(52.dp)
                )
                Spacer(modifier = Modifier.height(14.dp))
                Text(
                    text = "API LICENSE SUSPENDED / EXPIRED",
                    color = Color.White,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.ExtraBold
                )
                Spacer(modifier = Modifier.height(8.dp))
                Text(
                    text = config.clientLicenseMessage.ifBlank {
                        "Your PlayLive Commercial API subscription is currently inactive. Please contact the API Administrator to renew your monthly license."
                    },
                    color = TextSecondary,
                    fontSize = 13.sp,
                    lineHeight = 19.sp
                )
                Spacer(modifier = Modifier.height(20.dp))
                Button(
                    onClick = {
                        coroutineScope.launch {
                            runCatching { repository.refreshLiveMatches(force = true) }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = CyanAccent, contentColor = Color.Black),
                    shape = RoundedCornerShape(50)
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(8.dp))
                    Text("Re-Check License Status", fontWeight = FontWeight.Bold)
                }
            }
        }
        return
    }

    // Top Level Navigation
    if (isInPipMode && currentStream != null) {
        PlayerScreen(
            match = activeMatch,
            channelTitle = activeChannelTitle,
            streams = activeStreams,
            playerManager = playerManager,
            forceLowQuality = config.forceLowQuality,
            isInPipMode = true,
            onBackClick = {
                currentScreen = AppScreen.MAIN_TABS
            },
            otherMatches = emptyList(),
            onSwitchMatch = {},
            onFavoriteToggle = {},
            onEnterPiP = onEnterPiP
        )
        return
    }

    when (currentScreen) {
        AppScreen.SPLASH -> {
            SplashScreen(
                config = config,
                onSplashFinished = {
                    currentScreen = AppScreen.MAIN_TABS
                }
            )
        }

        AppScreen.PLAYER -> {
            PlayerScreen(
                match = activeMatch,
                channelTitle = activeChannelTitle,
                streams = activeStreams,
                playerManager = playerManager,
                forceLowQuality = config.forceLowQuality,
                isInPipMode = isInPipMode,
                onBackClick = {
                    currentScreen = AppScreen.MAIN_TABS
                },
                otherMatches = matches.filter { it.id != activeMatch?.id },
                onSwitchMatch = { newMatch ->
                    openMatchModal(newMatch)
                },
                onFavoriteToggle = { repository.toggleMatchFavorite(it) },
                onEnterPiP = onEnterPiP
            )
        }

        AppScreen.MAIN_TABS -> {
            BackHandler(enabled = isSearching || selectedTab != NavTab.LIVE_EVENTS) {
                if (isSearching) {
                    isSearching = false
                    searchQuery = ""
                } else {
                    selectedTab = NavTab.LIVE_EVENTS
                }
            }
            Scaffold(
                topBar = {
                    Column {
                        val topTitle = when (selectedTab) {
                            NavTab.HIGHLIGHTS -> "Highlights"
                            NavTab.CATEGORIES -> "Categories"
                            NavTab.SPORTS -> "Channels"
                            NavTab.FAVOURITES -> "Saved"
                            else -> config.appTitle
                        }
                        TopSportsBar(
                            title = topTitle,
                            onTelegramClick = { showTelegramDialog = true },
                            onFavouritesClick = {
                                selectedTab = if (selectedTab == NavTab.FAVOURITES) {
                                    NavTab.LIVE_EVENTS
                                } else {
                                    NavTab.FAVOURITES
                                }
                            },
                            isFavouritesActive = selectedTab == NavTab.FAVOURITES,
                            onRefreshClick = {
                                coroutineScope.launch {
                                    snackbarHostState.showSnackbar("Refreshing live & upcoming matches and active streams...")
                                    val res = repository.syncFromRemoteFeed()
                                    res.fold(
                                        onSuccess = { count ->
                                            snackbarHostState.showSnackbar("Updated $count live & upcoming matches!")
                                        },
                                        onFailure = { err ->
                                            snackbarHostState.showSnackbar("Sync: ${err.localizedMessage ?: "Network error"}")
                                        }
                                    )
                                }
                            },
                            onSearchClick = { isSearching = !isSearching },
                            searchQuery = searchQuery,
                            isSearching = isSearching,
                            onSearchQueryChange = { searchQuery = it },
                            onCloseSearch = {
                                isSearching = false
                                searchQuery = ""
                            },
                            hasUpdateAvailable = hasUpdateAvailable,
                            onUpdateClick = { showUpdateDialog = true },
                            accentTheme = config.accentTheme
                        )

                        // Announcement Banner (Frosted White Glass) — visible on all tabs when non-blank
                        if (showAnnouncementBanner && config.announcement.isNotBlank()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 10.dp, vertical = 4.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(
                                        androidx.compose.ui.graphics.Brush.verticalGradient(
                                            colors = listOf(
                                                Color.White.copy(alpha = 0.12f),
                                                Color.White.copy(alpha = 0.05f)
                                            )
                                        )
                                    )
                                    .border(0.8.dp, Color.White.copy(alpha = 0.24f), RoundedCornerShape(10.dp))
                                    .padding(horizontal = 10.dp, vertical = 5.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Icon(
                                    Icons.Default.Campaign,
                                    contentDescription = null,
                                    tint = GoldYellow,
                                    modifier = Modifier.size(15.dp)
                                )
                                Spacer(modifier = Modifier.width(6.dp))
                                Text(
                                    text = config.announcement,
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        color = TextPrimary,
                                        fontSize = 10.5.sp
                                    ),
                                    maxLines = 1,
                                    modifier = Modifier.weight(1f)
                                )
                                IconButton(
                                    onClick = { showAnnouncementBanner = false },
                                    modifier = Modifier.size(18.dp)
                                ) {
                                    Icon(Icons.Default.Close, contentDescription = "Close", tint = TextSecondary, modifier = Modifier.size(13.dp))
                                }
                            }
                        }
                    }
                },
                snackbarHost = {
                    SnackbarHost(hostState = snackbarHostState)
                },
                bottomBar = {
                    Column {
                        // Frosted White Glass Mini Now-Playing Bar when a stream is active
                        if (currentStream != null && activeStreams.isNotEmpty()) {
                            val nowPlayingTitle = activeMatch?.let { "${it.team1Code} vs ${it.team2Code}" }
                                ?: activeChannelTitle
                                ?: currentStream?.name
                                ?: "Live Stream"
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 2.dp)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(
                                        androidx.compose.ui.graphics.Brush.verticalGradient(
                                            colors = listOf(
                                                Color.White.copy(alpha = 0.14f),
                                                Color.White.copy(alpha = 0.05f)
                                            )
                                        )
                                    )
                                    .border(
                                        width = 0.9.dp,
                                        brush = androidx.compose.ui.graphics.Brush.verticalGradient(
                                            colors = listOf(
                                                Color.White.copy(alpha = 0.38f),
                                                CyanAccent.copy(alpha = 0.28f)
                                            )
                                        ),
                                        shape = RoundedCornerShape(14.dp)
                                    )
                                    .clickable { currentScreen = AppScreen.PLAYER }
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(horizontal = 12.dp, vertical = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        modifier = Modifier.weight(1f)
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(28.dp)
                                                .clip(RoundedCornerShape(8.dp))
                                                .background(CyanAccent.copy(alpha = 0.14f))
                                                .border(0.7.dp, CyanAccent.copy(alpha = 0.45f), RoundedCornerShape(8.dp)),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(
                                                Icons.Default.LiveTv,
                                                contentDescription = null,
                                                tint = CyanAccent,
                                                modifier = Modifier.size(15.dp)
                                            )
                                        }
                                        Spacer(modifier = Modifier.width(9.dp))
                                        Column {
                                            Text(
                                                text = nowPlayingTitle,
                                                style = MaterialTheme.typography.bodySmall.copy(
                                                    fontWeight = FontWeight.Bold,
                                                    color = TextPrimary,
                                                    fontSize = 11.5.sp
                                                ),
                                                maxLines = 1
                                            )
                                            Text(
                                                text = currentStream?.name ?: "Tap to return to player",
                                                style = MaterialTheme.typography.labelSmall.copy(
                                                    color = CyanAccent,
                                                    fontSize = 9.5.sp
                                                ),
                                                maxLines = 1
                                            )
                                        }
                                    }
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        IconButton(
                                            onClick = {
                                                if (isPlayerPlaying) playerManager.pause() else playerManager.resume()
                                            },
                                            modifier = Modifier.size(30.dp)
                                        ) {
                                            Icon(
                                                if (isPlayerPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                                                contentDescription = "Play/Pause",
                                                tint = CyanAccent,
                                                modifier = Modifier.size(18.dp)
                                            )
                                        }
                                        IconButton(
                                            onClick = {
                                                playerManager.stopAndClear()
                                                activeMatch = null
                                                activeChannelTitle = null
                                                activeStreams = emptyList()
                                            },
                                            modifier = Modifier.size(28.dp)
                                        ) {
                                            Icon(
                                                Icons.Default.Close,
                                                contentDescription = "Close mini player",
                                                tint = TextSecondary,
                                                modifier = Modifier.size(15.dp)
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        BottomSportsNavBar(
                            selectedTab = selectedTab,
                            onTabSelected = { selectedTab = it },
                            accentTheme = config.accentTheme
                        )
                    }
                },
                containerColor = Color.Black
            ) { padding ->
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(Color.Black)
                        .padding(padding)
                ) {
                    // Deep Pitch-Black Background with subtle Aurora edge glow synced to Admin accentTheme
                    androidx.compose.foundation.Canvas(modifier = Modifier.fillMaxSize()) {
                        drawCircle(
                            brush = androidx.compose.ui.graphics.Brush.radialGradient(
                                colors = listOf(
                                    activeThemeColor.copy(alpha = 0.08f),
                                    Color.Transparent
                                ),
                                center = androidx.compose.ui.geometry.Offset(size.width * 0.15f, size.height * 0.12f),
                                radius = size.minDimension * 0.55f
                            ),
                            radius = size.minDimension * 0.55f,
                            center = androidx.compose.ui.geometry.Offset(size.width * 0.15f, size.height * 0.12f)
                        )
                        drawCircle(
                            brush = androidx.compose.ui.graphics.Brush.radialGradient(
                                colors = listOf(
                                    com.example.ui.theme.SkyBlue.copy(alpha = 0.05f),
                                    Color.Transparent
                                ),
                                center = androidx.compose.ui.geometry.Offset(size.width * 0.88f, size.height * 0.45f),
                                radius = size.minDimension * 0.52f
                            ),
                            radius = size.minDimension * 0.52f,
                            center = androidx.compose.ui.geometry.Offset(size.width * 0.88f, size.height * 0.45f)
                        )
                    }

                    when (selectedTab) {
                        NavTab.LIVE_EVENTS -> {
                            LiveEventsScreen(
                                matches = matches,
                                crexState = crexState,
                                selectedSport = selectedSport,
                                onSportSelect = { selectedSport = it },
                                selectedStatus = selectedStatus,
                                onStatusSelect = { selectedStatus = it },
                                onManualRefresh = {
                                    coroutineScope.launch {
                                        when (selectedStatus) {
                                            MatchStatus.LIVE -> {
                                                val s = repository.refreshLiveMatches(force = true)
                                                snackbarHostState.showSnackbar(
                                                    s.errorMessage ?: "Refreshed Live Football & Cricket matches"
                                                )
                                            }
                                            MatchStatus.UPCOMING -> {
                                                val s = repository.refreshUpcomingMatches(force = true)
                                                snackbarHostState.showSnackbar(
                                                    s.errorMessage ?: "Refreshed Upcoming Football & Cricket matches"
                                                )
                                            }
                                            MatchStatus.FINISHED -> {
                                                val s = repository.refreshFinishedMatches(force = true)
                                                snackbarHostState.showSnackbar(
                                                    s.errorMessage ?: "Refreshed Finished Football & Cricket matches"
                                                )
                                            }
                                            MatchStatus.UNKNOWN, null -> {
                                                val res = repository.syncFromRemoteFeed()
                                                res.fold(
                                                    onSuccess = { count ->
                                                        snackbarHostState.showSnackbar("Refreshed $count Football & Cricket matches")
                                                    },
                                                    onFailure = { err ->
                                                        snackbarHostState.showSnackbar("Sync Error: ${err.localizedMessage}")
                                                    }
                                                )
                                            }
                                        }
                                    }
                                },
                                onMatchClick = { match ->
                                    openMatchModal(match)
                                },
                                onFavoriteToggle = { repository.toggleMatchFavorite(it) },
                                onStreamSelectClick = { match ->
                                    openMatchModal(match)
                                },
                                searchQuery = searchQuery,
                                onSearchQueryChange = { searchQuery = it },
                                showHeroBanner = config.heroBannerVisible
                            )
                        }

                        NavTab.SPORTS -> {
                            SportsChannelsScreen(
                                channels = channels.filter { it.isEnabled },
                                selectedCategory = selectedChannelCategory,
                                onCategorySelect = { selectedChannelCategory = it },
                                onChannelClick = { channel ->
                                    val pubStreams = channel.publicEnabledStreams()
                                    if (pubStreams.size > 1) {
                                        streamPickerChannel = channel
                                        streamPickerMatch = null
                                        showStreamPickerModal = true
                                    } else {
                                        startPlaying(null, channel.name, pubStreams)
                                    }
                                },
                                onFavoriteToggle = { repository.toggleChannelFavorite(it) },
                                searchQuery = searchQuery
                            )
                        }

                        NavTab.CATEGORIES -> {
                            CategoriesScreen(
                                categories = categories,
                                searchQuery = searchQuery,
                                onCategoryClick = { cat ->
                                    val nameUpper = cat.name.uppercase()
                                    when {
                                        nameUpper.contains("LIVE EVENT") -> {
                                            selectedStatus = MatchStatus.LIVE
                                            selectedTab = NavTab.LIVE_EVENTS
                                        }
                                        nameUpper.contains("HIGHLIGHT") -> {
                                            selectedTab = NavTab.HIGHLIGHTS
                                        }
                                        nameUpper.contains("ALL CHANNEL") -> {
                                            selectedChannelCategory = "All"
                                            selectedTab = NavTab.SPORTS
                                        }
                                        else -> {
                                            val matchedChannelCat = channels
                                                .map { it.category }
                                                .firstOrNull { it.equals(cat.name, ignoreCase = true) }
                                                ?: "All"
                                            selectedChannelCategory = matchedChannelCat
                                            selectedTab = NavTab.SPORTS
                                        }
                                    }
                                }
                            )
                        }

                        NavTab.HIGHLIGHTS -> {
                            HighlightsScreen(
                                highlights = highlights,
                                searchQuery = searchQuery,
                                onHighlightClick = { highlight ->
                                    openHighlightModal(highlight)
                                }
                            )
                        }

                        NavTab.FAVOURITES -> {
                            FavouritesScreen(
                                favoriteMatches = matches.filter { it.isFavorite },
                                favoriteChannels = channels.filter { it.isFavorite },
                                searchQuery = searchQuery,
                                currentUser = currentUser,
                                isAuthLoading = isAuthLoading,
                                authErrorMessage = authErrorMessage,
                                onGoogleSignInClick = {
                                    coroutineScope.launch {
                                        isAuthLoading = true
                                        authErrorMessage = null
                                        val res = signInWithGoogleInteractive(context)
                                        isAuthLoading = false
                                        res.fold(
                                            onSuccess = {
                                                snackbarHostState.showSnackbar("Signed in as ${it.email ?: it.displayName ?: "Google User"}")
                                            },
                                            onFailure = { err ->
                                                authErrorMessage = err.localizedMessage
                                            }
                                        )
                                    }
                                },
                                onGoogleSignOutClick = {
                                    coroutineScope.launch {
                                        isAuthLoading = true
                                        authErrorMessage = null
                                        withContext(NonCancellable) {
                                            runCatching { repository.stopCloudSync() }
                                            runCatching { Firebase.auth.signOut() }
                                        }
                                        isAuthLoading = false
                                        snackbarHostState.showSnackbar("Signed out of Google Cloud Sync")
                                    }
                                },
                                onMatchClick = { match ->
                                    openMatchModal(match)
                                },
                                onChannelClick = { channel ->
                                    val pubStreams = channel.publicEnabledStreams()
                                    if (pubStreams.size > 1) {
                                        streamPickerChannel = channel
                                        streamPickerMatch = null
                                        streamPickerHighlight = null
                                        showStreamPickerModal = true
                                    } else {
                                        startPlaying(null, channel.name, pubStreams)
                                    }
                                },
                                onMatchFavoriteToggle = { repository.toggleMatchFavorite(it) },
                                onChannelFavoriteToggle = { repository.toggleChannelFavorite(it) },
                                onStreamSelectClick = { match ->
                                    openMatchModal(match)
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    // Modal: Stream selection & on-demand CREX getSV3 match details
    if (showStreamPickerModal && (streamPickerMatch != null || streamPickerChannel != null || streamPickerHighlight != null)) {
        val currentMatch = streamPickerMatch
        val currentChannel = streamPickerChannel
        val currentHighlight = streamPickerHighlight
        if (currentMatch != null) {
            val latestMatch = matches.find { it.id == currentMatch.id } ?: currentMatch
            val pubStreams = latestMatch.publicEnabledStreams()
            val detailState = crexState.activeDetailState.takeIf {
                it.matchId == latestMatch.id.removePrefix("crex-")
            }
            val matchedHighlight = remember(latestMatch.id, latestMatch.team1Name, latestMatch.team2Name, highlights) {
                highlights.firstOrNull { hl ->
                    (hl.team1Name.equals(latestMatch.team1Name, ignoreCase = true) &&
                        hl.team2Name.equals(latestMatch.team2Name, ignoreCase = true)) ||
                        (hl.team1Name.equals(latestMatch.team2Name, ignoreCase = true) &&
                            hl.team2Name.equals(latestMatch.team1Name, ignoreCase = true))
                }
            }
            MultipleStreamsModalDialog(
                streams = pubStreams,
                currentSelectedStream = pubStreams.firstOrNull(),
                match = latestMatch,
                matchTitle = "${latestMatch.team1Name} vs ${latestMatch.team2Name}",
                matchTournament = latestMatch.tournament,
                matchStatus = latestMatch.status.name,
                isLoadingStreams = isResolvingMatchStreams,
                matchDetailState = detailState,
                onRefreshDetail = {
                    coroutineScope.launch {
                        repository.loadMatchDetailOnDemand(latestMatch.id, force = true)
                    }
                },
                approvedHighlightUrl = latestMatch.approvedHighlightUrl,
                matchedHighlightItem = matchedHighlight,
                onWatchHighlight = { highlightUrl ->
                    showStreamPickerModal = false
                    streamPickerMatch = null
                    val hlTitle = "${latestMatch.team1Code} vs ${latestMatch.team2Code} Highlights"
                    coroutineScope.launch {
                        val tempHl = HighlightItem(
                            id = "highlight-${latestMatch.id}",
                            title = hlTitle,
                            tournament = latestMatch.tournament,
                            duration = "Highlights",
                            thumbnailUrl = "",
                            videoUrl = highlightUrl,
                            sport = latestMatch.sport
                        )
                        val resolved = repository.resolveHighlightStreamsOnDemand(tempHl)
                        startPlaying(null, hlTitle, resolved)
                    }
                },
                onWatchHighlightItem = { hl ->
                    openHighlightModal(hl)
                },
                onToggleFavorite = {
                    repository.toggleMatchFavorite(latestMatch.id)
                },
                broadcastChannels = latestMatch.broadcastChannels,
                onStreamSelected = { selected ->
                    showStreamPickerModal = false
                    streamPickerMatch = null
                    startPlaying(latestMatch, null, listOf(selected) + pubStreams.filter { it.id != selected.id })
                },
                onDismiss = {
                    showStreamPickerModal = false
                    streamPickerMatch = null
                }
            )
        } else if (currentChannel != null) {
            val pubStreams = currentChannel.publicEnabledStreams()
            MultipleStreamsModalDialog(
                streams = pubStreams,
                currentSelectedStream = pubStreams.firstOrNull(),
                matchTitle = currentChannel.name,
                matchTournament = currentChannel.category.uppercase(),
                matchStatus = "LIVE",
                onStreamSelected = { selected ->
                    showStreamPickerModal = false
                    streamPickerChannel = null
                    startPlaying(null, currentChannel.name, listOf(selected) + pubStreams.filter { it.id != selected.id })
                },
                onDismiss = {
                    showStreamPickerModal = false
                    streamPickerChannel = null
                }
            )
        } else if (currentHighlight != null) {
            MultipleStreamsModalDialog(
                streams = resolvedHighlightStreams,
                currentSelectedStream = resolvedHighlightStreams.firstOrNull(),
                matchTitle = currentHighlight.title,
                matchTournament = currentHighlight.tournament,
                matchStatus = "HIGHLIGHTS",
                isLoadingStreams = isResolvingMatchStreams,
                onStreamSelected = { selected ->
                    showStreamPickerModal = false
                    streamPickerHighlight = null
                    startPlaying(
                        null,
                        currentHighlight.title,
                        listOf(selected) + resolvedHighlightStreams.filter { it.id != selected.id }
                    )
                },
                onDismiss = {
                    showStreamPickerModal = false
                    streamPickerHighlight = null
                }
            )
        }
    }

    // Modal: Telegram community dialog (Black Glassmorphism)
    if (showTelegramDialog) {
        AlertDialog(
            onDismissRequest = { showTelegramDialog = false },
            modifier = Modifier.border(
                width = 1.dp,
                brush = androidx.compose.ui.graphics.Brush.verticalGradient(
                    colors = listOf(Color.White.copy(alpha = 0.38f), Color.White.copy(alpha = 0.14f))
                ),
                shape = RoundedCornerShape(22.dp)
            ),
            shape = RoundedCornerShape(22.dp),
            icon = { Icon(Icons.Default.Send, contentDescription = null, tint = CyanAccent) },
            title = { Text("Join Telegram Community", color = TextPrimary, fontWeight = FontWeight.Bold, fontSize = 16.sp) },
            text = {
                Text(
                    "Join our sports live stream updates channel on Telegram to get instant match notifications, direct links, and server status.",
                    color = TextSecondary,
                    fontSize = 12.5.sp
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        try {
                            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(config.telegramLink))
                            context.startActivity(intent)
                        } catch (e: Exception) {
                            // Fallback
                        }
                        showTelegramDialog = false
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = CyanAccent)
                ) {
                    Text("Open Telegram", color = Color.Black, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                }
            },
            dismissButton = {
                TextButton(onClick = { showTelegramDialog = false }) {
                    Text("Close", color = TextSecondary, fontSize = 12.sp)
                }
            },
            containerColor = Color(0xFF0A0E17)
        )
    }

    // Modal: In-App Online Update & Live UI Sync Dialog (Mirror Glassmorphism)
    if (showUpdateDialog || (hasUpdateAvailable && config.forceUpdate)) {
        val isNewVersionAvailable = hasUpdateAvailable

        AlertDialog(
            onDismissRequest = {
                if (!config.forceUpdate) {
                    showUpdateDialog = false
                    dismissedUpdateVersion = config.latestVersion.trim()
                }
            },
            modifier = Modifier.border(
                width = 1.dp,
                brush = androidx.compose.ui.graphics.Brush.verticalGradient(
                    colors = listOf(Color(0xFF22C55E).copy(alpha = 0.65f), Color.White.copy(alpha = 0.16f))
                ),
                shape = RoundedCornerShape(22.dp)
            ),
            shape = RoundedCornerShape(22.dp),
            icon = {
                Icon(
                    Icons.Default.Refresh,
                    contentDescription = null,
                    tint = if (isNewVersionAvailable) Color(0xFF22C55E) else CyanAccent
                )
            },
            title = {
                Text(
                    text = if (isNewVersionAvailable) {
                        "New Update Available (v${config.latestVersion})"
                    } else {
                        "Online App Update & Live UI Sync"
                    },
                    color = TextPrimary,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 16.sp
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Installed Version: v${AppConfig.INSTALLED_APP_VERSION} • Latest Cloud Version: v${config.latestVersion}",
                        color = Color(0xFF22C55E),
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp
                    )
                    Text(
                        text = config.updateReleaseNotes.ifBlank {
                            "Live UI changes, match cards, Hero banners, and stream servers update automatically in real time without reinstalling. Tap below to download the latest APK directly inside the app."
                        },
                        color = TextSecondary,
                        fontSize = 12.5.sp
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        val rawTargetUrl = SecurityVault.decryptStreamPayload(effectiveUpdateUrl).trim()
                        if (rawTargetUrl.startsWith("http://") || rawTargetUrl.startsWith("https://")) {
                            coroutineScope.launch {
                                val resolvedUrl = repository.resolveDirectApkDownloadUrl(rawTargetUrl)
                                val isDirectApk = resolvedUrl.substringBefore("?").endsWith(".apk", ignoreCase = true)
                                if (isDirectApk) {
                                    val started = enqueueInAppApkDownload(context, resolvedUrl, config.latestVersion)
                                    if (started) {
                                        snackbarHostState.showSnackbar("Downloading PlayLive v${config.latestVersion} update...")
                                    } else {
                                        runCatching {
                                            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(resolvedUrl)))
                                        }
                                    }
                                } else {
                                    runCatching {
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(resolvedUrl)))
                                    }
                                }
                            }
                        }
                        if (!config.forceUpdate) {
                            showUpdateDialog = false
                            dismissedUpdateVersion = config.latestVersion.trim()
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF22C55E))
                ) {
                    Text("Download Update (1-Click)", color = Color.Black, fontWeight = FontWeight.ExtraBold, fontSize = 12.sp)
                }
            },
            dismissButton = {
                if (!config.forceUpdate) {
                    TextButton(
                        onClick = {
                            showUpdateDialog = false
                            dismissedUpdateVersion = config.latestVersion.trim()
                        }
                    ) {
                        Text("Later", color = TextSecondary, fontSize = 12.sp)
                    }
                }
            },
            containerColor = Color(0xFF0A0E17)
        )
    }

    // Modal: Promotional Match Poster Popup (Controlled Live from Admin Panel)
    var dismissedPromoKey by remember { mutableStateOf("") }
    val currentPromoKey = "${config.promoPopupTitle}_${config.promoPopupImageUrl}_${config.promoPopupStreamUrl}"

    if (config.promoPopupEnabled && config.promoPopupTitle.isNotBlank() && dismissedPromoKey != currentPromoKey) {
        AlertDialog(
            onDismissRequest = { dismissedPromoKey = currentPromoKey },
            modifier = Modifier.border(
                width = 1.2.dp,
                brush = androidx.compose.ui.graphics.Brush.verticalGradient(
                    colors = listOf(activeThemeColor.copy(alpha = 0.85f), Color.White.copy(alpha = 0.18f))
                ),
                shape = RoundedCornerShape(24.dp)
            ),
            shape = RoundedCornerShape(24.dp),
            title = {
                Text(
                    text = config.promoPopupTitle,
                    color = TextPrimary,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 16.sp
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (config.promoPopupImageUrl.isNotBlank()) {
                        coil.compose.AsyncImage(
                            model = config.promoPopupImageUrl,
                            contentDescription = config.promoPopupTitle,
                            contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(155.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .border(1.dp, Color.White.copy(alpha = 0.22f), RoundedCornerShape(14.dp))
                        )
                    }
                    if (config.promoPopupMessage.isNotBlank()) {
                        Text(
                            text = config.promoPopupMessage,
                            color = TextSecondary,
                            fontSize = 12.5.sp
                        )
                    }
                }
            },
            confirmButton = {
                if (config.promoPopupStreamUrl.isNotBlank()) {
                    Button(
                        onClick = {
                            val decStream = SecurityVault.decryptStreamPayload(config.promoPopupStreamUrl).trim()
                            dismissedPromoKey = currentPromoKey
                            if (decStream.startsWith("http://") || decStream.startsWith("https://")) {
                                startPlaying(
                                    match = null,
                                    title = config.promoPopupTitle,
                                    streams = listOf(
                                        StreamSource(
                                            id = "promo-live",
                                            name = config.promoPopupTitle,
                                            quality = "FHD",
                                            url = decStream,
                                            isDefault = true,
                                            isEnabled = true
                                        )
                                    )
                                )
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = activeThemeColor)
                    ) {
                        Text("▶ Watch Live Now", color = Color.Black, fontWeight = FontWeight.ExtraBold, fontSize = 12.sp)
                    }
                }
            },
            dismissButton = {
                TextButton(onClick = { dismissedPromoKey = currentPromoKey }) {
                    Text("Close", color = TextSecondary, fontSize = 12.sp)
                }
            },
            containerColor = Color(0xFF0A0E17)
        )
    }
}

private fun enqueueInAppApkDownload(
    context: Context,
    apkUrl: String,
    versionLabel: String
): Boolean {
    return runCatching {
        val appCtx = context.applicationContext
        val downloadDir = appCtx.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: return false
        val safeVer = versionLabel.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "latest" }
        val fileName = "PlayLive-v$safeVer.apk"
        val destFile = File(downloadDir, fileName)
        if (destFile.exists()) {
            destFile.delete()
        }

        val dm = appCtx.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return false
        val request = DownloadManager.Request(Uri.parse(apkUrl))
            .setTitle("PlayLive Update v$versionLabel")
            .setDescription("Downloading latest PlayLive APK...")
            .setMimeType("application/vnd.android.package-archive")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setDestinationInExternalFilesDir(appCtx, Environment.DIRECTORY_DOWNLOADS, fileName)

        val downloadId = dm.enqueue(request)
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(ctx: Context, intent: Intent) {
                val id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L)
                if (id != downloadId) return
                runCatching { appCtx.unregisterReceiver(this) }

                val query = DownloadManager.Query().setFilterById(downloadId)
                val succeeded = dm.query(query)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val statusIdx = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS)
                        statusIdx >= 0 && cursor.getInt(statusIdx) == DownloadManager.STATUS_SUCCESSFUL
                    } else {
                        false
                    }
                } ?: false

                if (succeeded && destFile.exists()) {
                    runCatching {
                        val apkUri = FileProvider.getUriForFile(
                            appCtx,
                            "${appCtx.packageName}.fileprovider",
                            destFile
                        )
                        val installIntent = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(apkUri, "application/vnd.android.package-archive")
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        appCtx.startActivity(installIntent)
                    }
                }
            }
        }
        ContextCompat.registerReceiver(
            appCtx,
            receiver,
            IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE),
            ContextCompat.RECEIVER_EXPORTED
        )
        true
    }.getOrDefault(false)
}



