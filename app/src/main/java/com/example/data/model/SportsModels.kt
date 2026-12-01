package com.example.data.model

import java.util.UUID

data class SportsChannel(
    val id: String = UUID.randomUUID().toString(),
    val name: String, // e.g. "TNT Sports", "BeIN Sports", "Sky Cricket"
    val category: String = "Sports",
    val logoText: String = "", // Short badge text e.g. "TNT", "TSN"
    val logoUrl: String = "",
    val streams: List<StreamSource> = emptyList(),
    val isFavorite: Boolean = false,
    val isEnabled: Boolean = true
) {
    fun publicEnabledStreams(): List<StreamSource> {
        return streams
            .filter {
                val decUrl = com.example.security.SecurityVault.decryptStreamPayload(it.url).trim()
                it.isEnabled && decUrl.isNotBlank()
            }
            .sortedWith(
                compareBy<StreamSource> { it.isBackup }
                    .thenByDescending { it.isDefault }
                    .thenBy { it.priorityOrder }
            )
    }
}

data class CategoryItem(
    val id: String = UUID.randomUUID().toString(),
    val name: String, // e.g. "SPORTS", "FANCODE IND", "SONYLIV LIVE"
    val channelCount: Int = 12,
    val iconName: String = "sports"
)

data class HighlightItem(
    val id: String = UUID.randomUUID().toString(),
    val title: String,
    val tournament: String,
    val categoryLabel: String = "Football",
    val eventLogo: String = "",
    val team1Name: String = "",
    val team2Name: String = "",
    val team1Logo: String = "",
    val team2Logo: String = "",
    val timeText: String = "",
    val dateText: String = "",
    val timestampEpochMs: Long = 0L,
    val duration: String,
    val thumbnailUrl: String = "",
    val videoUrl: String,
    val sport: SportType = SportType.FOOTBALL,
    val matchId: String? = null,
    val isFavorite: Boolean = false,
    val isApproved: Boolean = true
)

data class FootballCompetitionOption(
    val leagueId: String,
    val name: String,
    val category: String, // "International" or "Club"
    val isNationalTeam: Boolean
)

data class ProviderSyncDiagnostics(
    val providerName: String,
    val enabled: Boolean = true,
    val lastSyncEpochMs: Long? = null,
    val lastSyncDhakaText: String = "Never",
    val statusText: String = "Idle",
    val lastError: String? = null,
    val activeMatchCount: Int = 0,
    val isStale: Boolean = false
)

data class UnmappedAssociationNotice(
    val previousMatchId: String,
    val sport: SportType,
    val team1Name: String,
    val team2Name: String,
    val tournament: String,
    val hadFavorite: Boolean,
    val preservedStreams: List<StreamSource> = emptyList(),
    val detectedAtDhaka: String,
    val reason: String
)

data class AppConfig(
    val appTitle: String = "PLAYLIVE",
    val version: String = "2.3.0",
    val latestVersion: String = "2.3.0",
    val updateDownloadUrl: String = "https://github.com/adriyanmimu-tech/Play/releases/latest",
    val updateReleaseNotes: String = "নতুন আল্ট্রা-ফাস্ট সার্ভার, বাফার-ফ্রি স্ট্রিমিং এবং নতুন UI আপডেট যুক্ত করা হয়েছে।",
    val forceUpdate: Boolean = false,
    val heroBannerVisible: Boolean = true,
    val accentTheme: String = "CYAN_NEON",
    val promoPopupEnabled: Boolean = false,
    val promoPopupTitle: String = "",
    val promoPopupMessage: String = "",
    val promoPopupImageUrl: String = "",
    val promoPopupStreamUrl: String = "",
    val announcement: String = "Welcome to PLAYLIVE! All Sports • Live • Anytime • Anywhere in Ultra HD.",
    val telegramLink: String = "https://t.me/sports_live_streams",
    val adminPin: String = "1234",
    val forceLowQuality: Boolean = false,
    val isHardwareAccelerationEnabled: Boolean = true,
    val remoteFeedUrl: String = com.example.security.SecurityVault.crexLiveUrl(),
    val autoSyncOnLaunch: Boolean = true,
    val footballSyncEnabled: Boolean = true,
    val cricketSyncEnabled: Boolean = true,
    val autoRefreshIntervalSec: Int = 20,
    val enabledFootballLeagues: Set<String> = DEFAULT_ENABLED_FOOTBALL_LEAGUES,
    val customM3uBlock: String = "",
    val activeClientLicenseKey: String = DEFAULT_CLIENT_API_KEY,
    val clientLicenseSuspended: Boolean = false,
    val clientLicenseMessage: String = "",
    val clientUpdateDownloadUrl: String = "",
    val maintenanceMode: Boolean = false,
    val maintenanceMessage: String = "",
    val pipEnabled: Boolean = true,
    val liveTargetOffsetMs: Int = 16000,
    val liveBufferAfterRebufferMs: Int = 5500,
    val securityShieldEnabled: Boolean = true
) {
    companion object {
        const val INSTALLED_APP_VERSION = "2.3.0"
        // Empty = Master Owner APK (never expires). Set a buyer's "plv_live_..." key here when building a Client APK!
        const val DEFAULT_CLIENT_API_KEY = ""
        val DEFAULT_ENABLED_FOOTBALL_LEAGUES: Set<String> = setOf(
            // Required International & Major Tournaments
            "uefa.champions",
            "fifa.worldq.uefa",
            "fifa.worldq.conmebol",
            "uefa.nations",
            // Required Major Club Leagues (Big Five)
            "eng.1",
            "esp.1",
            "ita.1",
            "ger.1",
            "fra.1",
            // Additional Verified Senior International Competitions
            "fifa.world",
            "fifa.worldq.concacaf",
            "fifa.worldq.afc",
            "fifa.worldq.caf",
            "fifa.worldq.ofc",
            "fifa.friendly",
            "conmebol.america",
            "uefa.euro",
            "caf.nations",
            "afc.cup",
            "concacaf.gold",
            // Additional Verified Senior First-Team Club Competitions
            "uefa.europa",
            "uefa.europa.conf",
            "conmebol.libertadores",
            "conmebol.sudamericana",
            "ned.1",
            "por.1",
            "bel.1",
            "tur.1",
            "sco.1",
            "sui.1",
            "aut.1",
            "gre.1",
            "bra.1",
            "arg.1",
            "usa.1",
            "mex.1",
            "ksa.1",
            "jpn.1",
            "aus.1",
            "ind.1",
            "eng.fa",
            "esp.2",
            "esp.copa_del_rey",
            "ita.coppa_italia",
            "ger.dfb_pokal",
            "fra.coupe_de_france"
        )
    }
}

data class M3U8CheckResult(
    val url: String,
    val isOnline: Boolean,
    val httpStatusCode: Int = 0,
    val latencyMs: Long = 0,
    val contentType: String = "",
    val isHlsStream: Boolean = false,
    val message: String = ""
)

data class BulkM3uScanItem(
    val id: String = UUID.randomUUID().toString(),
    val name: String,
    val url: String,
    val category: String = "Sports",
    val quality: String = "1080p",
    val logoUrl: String = "",
    val userAgent: String? = null,
    val referer: String? = null,
    val autoMatchedTarget: String = "Sports • All Live Events",
    val checkResult: M3U8CheckResult? = null
)

