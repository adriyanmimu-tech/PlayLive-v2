package com.example.ui.components

import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import coil.compose.AsyncImage
import com.example.data.model.LiveMatch
import com.example.data.model.MatchStatus
import com.example.data.model.SportType
import com.example.data.model.StreamSource
import com.example.data.util.TeamFlagResolver
import com.example.ui.theme.*
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

import androidx.compose.foundation.Image
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import coil.request.ImageRequest
import com.example.R

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun TopSportsBar(
    title: String = "PLAYLIVE",
    onTelegramClick: () -> Unit,
    onFavouritesClick: () -> Unit = {},
    isFavouritesActive: Boolean = false,
    onRefreshClick: () -> Unit,
    onSearchClick: () -> Unit,
    searchQuery: String = "",
    isSearching: Boolean = false,
    onSearchQueryChange: (String) -> Unit = {},
    onCloseSearch: () -> Unit = {},
    hasUpdateAvailable: Boolean = false,
    onUpdateClick: () -> Unit = {},
    accentTheme: String = "CYAN_NEON"
) {
    val activeAccent = when (accentTheme.uppercase()) {
        "GOLD_VIP" -> GoldYellow
        "CRICKET_GREEN" -> LiveGreen
        "FOOTBALL_RED" -> LiveRed
        else -> CyanAccent
    }
    Surface(
        color = Color.Black.copy(alpha = 0.55f),
        modifier = Modifier
            .fillMaxWidth()
            .statusBarsPadding()
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(
                    Brush.verticalGradient(
                        colors = listOf(
                            Color.White.copy(alpha = 0.04f),
                            Color(0x05FFFFFF)
                        )
                    )
                )
        ) {
            if (isSearching) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedTextField(
                        value = searchQuery,
                        onValueChange = onSearchQueryChange,
                        modifier = Modifier
                            .weight(1f)
                            .testTag("search_input"),
                        placeholder = {
                            Text(
                                "Search matches, leagues, channels...",
                                color = TextSecondary,
                                fontSize = 12.5.sp
                            )
                        },
                        singleLine = true,
                        shape = RoundedCornerShape(18.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = TextPrimary,
                            unfocusedTextColor = TextPrimary,
                            focusedBorderColor = CyanAccent,
                            unfocusedBorderColor = MirrorGlassBorder,
                            focusedContainerColor = Color.White.copy(alpha = 0.08f),
                            unfocusedContainerColor = MirrorGlassBg
                        ),
                        leadingIcon = {
                            Icon(
                                Icons.Default.Search,
                                contentDescription = null,
                                tint = CyanAccent,
                                modifier = Modifier.size(18.dp)
                            )
                        },
                        trailingIcon = {
                            IconButton(onClick = onCloseSearch) {
                                Icon(Icons.Default.Close, contentDescription = "Close search", tint = TextSecondary)
                            }
                        }
                    )
                }
            } else {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        // App Logo Badge inside Top Bar
                        Box(
                            modifier = Modifier
                                .size(26.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(Color.White)
                                .border(0.8.dp, MirrorGlassBorder, RoundedCornerShape(8.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Image(
                                painter = painterResource(id = R.drawable.ic_app_logo),
                                contentDescription = "PLAYLIVE Logo",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize()
                            )
                        }
                        Text(
                            text = title.ifBlank { "PLAYLIVE" },
                            style = MaterialTheme.typography.titleLarge.copy(
                                fontWeight = FontWeight.ExtraBold,
                                color = Color.White,
                                fontSize = 18.sp,
                                letterSpacing = 0.5.sp
                            )
                        )
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .background(MirrorGlassBg)
                                .border(1.dp, activeAccent.copy(alpha = 0.55f), RoundedCornerShape(6.dp))
                                .padding(horizontal = 5.dp, vertical = 1.5.dp)
                        ) {
                            Text(
                                text = "PRO",
                                style = MaterialTheme.typography.labelSmall.copy(
                                    color = activeAccent,
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 8.sp,
                                    letterSpacing = 0.7.sp
                                )
                            )
                        }
                    }

                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        // Online App Update Mirror Glass Button (glows when new update is available)
                        Box(
                            modifier = Modifier
                                .size(31.dp)
                                .mirrorGlassCard(cornerRadius = 10.dp)
                                .then(
                                    if (hasUpdateAvailable) {
                                        Modifier.border(1.dp, LiveGreen, RoundedCornerShape(10.dp))
                                    } else {
                                        Modifier
                                    }
                                )
                                .clickable(onClick = onUpdateClick)
                                .testTag("update_header_button"),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                Icons.Default.SystemUpdate,
                                contentDescription = "Online App Update",
                                tint = if (hasUpdateAvailable) LiveGreen else GoldYellow,
                                modifier = Modifier.size(15.dp)
                            )
                            if (hasUpdateAvailable) {
                                Box(
                                    modifier = Modifier
                                        .align(Alignment.TopEnd)
                                        .padding(3.dp)
                                        .size(6.dp)
                                        .clip(CircleShape)
                                        .background(LiveGreen)
                                )
                            }
                        }

                        // Telegram Community Mirror Glass Button
                        Box(
                            modifier = Modifier
                                .size(31.dp)
                                .mirrorGlassCard(cornerRadius = 10.dp)
                                .clickable(onClick = onTelegramClick)
                                .testTag("telegram_header_button"),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                Icons.Default.Send,
                                contentDescription = "Telegram",
                                tint = activeAccent,
                                modifier = Modifier.size(15.dp)
                            )
                        }

                        // Refresh Mirror Glass Button
                        Box(
                            modifier = Modifier
                                .size(31.dp)
                                .mirrorGlassCard(cornerRadius = 10.dp)
                                .clickable(onClick = onRefreshClick)
                                .testTag("refresh_button"),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                Icons.Default.Refresh,
                                contentDescription = "Refresh",
                                tint = activeAccent,
                                modifier = Modifier.size(16.dp)
                            )
                        }

                        // Search Mirror Glass Button
                        Box(
                            modifier = Modifier
                                .size(31.dp)
                                .mirrorGlassCard(cornerRadius = 10.dp)
                                .clickable(onClick = onSearchClick)
                                .testTag("search_button"),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                Icons.Default.Search,
                                contentDescription = "Search",
                                tint = Color.White,
                                modifier = Modifier.size(16.dp)
                            )
                        }
                    }
                }
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(1.dp)
                    .background(
                        Brush.horizontalGradient(
                            colors = listOf(
                                Color.Transparent,
                                MirrorGlassInsetTop,
                                activeAccent.copy(alpha = 0.45f),
                                MirrorGlassInsetTop,
                                Color.Transparent
                            )
                        )
                    )
            )
        }
    }
}

enum class NavTab(val label: String, val icon: ImageVector, val showInBottomBar: Boolean = true) {
    SPORTS("Channels", Icons.Default.LiveTv, true),
    CATEGORIES("Categories", Icons.Default.Tv, true),
    LIVE_EVENTS("LIVE", Icons.Default.Podcasts, true),
    HIGHLIGHTS("Highlights", Icons.Default.VideoLibrary, true),
    FAVOURITES("Saved", Icons.Default.Star, true)
}

@Composable
fun BottomSportsNavBar(
    selectedTab: NavTab,
    onTabSelected: (NavTab) -> Unit,
    accentTheme: String = "CYAN_NEON"
) {
    val activeAccent = when (accentTheme.uppercase()) {
        "GOLD_VIP" -> GoldYellow
        "CRICKET_GREEN" -> LiveGreen
        "FOOTBALL_RED" -> LiveRed
        else -> CyanAccent
    }
    val visibleTabs = remember { NavTab.entries.filter { it.showInBottomBar } }
    val infiniteTransition = rememberInfiniteTransition(label = "live_nav_pulse")
    val livePulseAlpha by infiniteTransition.animateFloat(
        initialValue = 0.45f,
        targetValue = 1.0f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "live_pulse_alpha"
    )

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 10.dp, vertical = 5.dp)
    ) {
        // Outer 3D Dock Base Shadow + Mirror Glass Dock
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(64.dp)
                .mirrorGlassCard(cornerRadius = 26.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 5.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                visibleTabs.forEach { tab ->
                    val isSelected = tab == selectedTab
                    val isCenterLive = tab == NavTab.LIVE_EVENTS

                    if (isCenterLive) {
                        // Realistic 3D Center LIVE Button (3D Raised Capsule + Glossy 3D Sphere Orb)
                        Box(
                            modifier = Modifier
                                .weight(1.16f)
                                .fillMaxHeight()
                                .clip(RoundedCornerShape(20.dp))
                                .background(
                                    // 3D Bottom Rim / Extrusion Base
                                    Brush.verticalGradient(
                                        colors = if (isSelected) {
                                            listOf(
                                                Color(0xFFFF2E54).copy(alpha = 0.75f),
                                                Color(0xFF880E2B),
                                                Color(0xFF04070E)
                                            )
                                        } else {
                                            listOf(
                                                Color(0xFFFF2E54).copy(alpha = 0.42f),
                                                Color(0xFF1A0D18),
                                                Color(0xFF050811)
                                            )
                                        }
                                    )
                                )
                                .clickable { onTabSelected(tab) }
                                .testTag("nav_tab_${tab.name.lowercase()}"),
                            contentAlignment = Alignment.TopCenter
                        ) {
                            // Raised 3D Upper Face (leaves 2.2dp 3D lip at bottom)
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .fillMaxHeight()
                                    .padding(bottom = 2.2.dp)
                                    .clip(RoundedCornerShape(20.dp))
                                    .background(
                                        Brush.verticalGradient(
                                            colors = if (isSelected) {
                                                listOf(
                                                    Color(0xFF2B1222),
                                                    Color(0xFF170B18),
                                                    Color(0xFF080D1A)
                                                )
                                            } else {
                                                listOf(
                                                    Color(0xFF1B1524),
                                                    Color(0xFF0E1220),
                                                    Color(0xFF070A12)
                                                )
                                            }
                                        )
                                    )
                                    .border(
                                        width = if (isSelected) 1.3.dp else 1.dp,
                                        brush = Brush.verticalGradient(
                                            colors = if (isSelected) {
                                                listOf(
                                                    Color.White.copy(alpha = 0.92f),
                                                    LiveRed.copy(alpha = 0.90f),
                                                    activeAccent.copy(alpha = 0.70f)
                                                )
                                            } else {
                                                listOf(
                                                    Color.White.copy(alpha = 0.50f),
                                                    LiveRed.copy(alpha = 0.50f),
                                                    Color.White.copy(alpha = 0.16f)
                                                )
                                            }
                                        ),
                                        shape = RoundedCornerShape(20.dp)
                                    ),
                                contentAlignment = Alignment.Center
                            ) {
                                // Top 3D Curved Specular Shine
                                Box(
                                    modifier = Modifier
                                        .align(Alignment.TopCenter)
                                        .fillMaxWidth(0.82f)
                                        .height(12.dp)
                                        .clip(RoundedCornerShape(bottomStart = 12.dp, bottomEnd = 12.dp))
                                        .background(
                                            Brush.verticalGradient(
                                                colors = listOf(
                                                    Color.White.copy(alpha = if (isSelected) 0.45f else 0.24f),
                                                    Color.Transparent
                                                )
                                            )
                                        )
                                )

                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.Center
                                ) {
                                    // 3D Glossy Crimson/Cyan Sphere Orb containing Live Icon
                                    Box(
                                        modifier = Modifier
                                            .size(26.dp)
                                            .clip(CircleShape)
                                            .background(
                                                Brush.radialGradient(
                                                    colors = listOf(
                                                        Color(0xFFFF6B8B),
                                                        LiveRed,
                                                        Color(0xFF7A0920)
                                                    ),
                                                    center = Offset(18f, 16f),
                                                    radius = 40f
                                                )
                                            )
                                            .border(
                                                width = 1.dp,
                                                brush = Brush.verticalGradient(
                                                    colors = listOf(
                                                        Color.White.copy(alpha = 0.88f),
                                                        LiveRed.copy(alpha = 0.55f),
                                                        Color.Black.copy(alpha = 0.65f)
                                                    )
                                                ),
                                                shape = CircleShape
                                            ),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        // Sphere top gloss dot
                                        Box(
                                            modifier = Modifier
                                                .align(Alignment.TopCenter)
                                                .padding(top = 2.dp)
                                                .size(width = 12.dp, height = 5.dp)
                                                .clip(CircleShape)
                                                .background(Color.White.copy(alpha = 0.48f))
                                        )
                                        Icon(
                                            imageVector = tab.icon,
                                            contentDescription = "LIVE",
                                            tint = Color.White,
                                            modifier = Modifier.size(14.5.dp)
                                        )
                                    }

                                    Spacer(modifier = Modifier.height(2.dp))

                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(3.5.dp)
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(5.5.dp)
                                                .clip(CircleShape)
                                                .background(LiveRed.copy(alpha = livePulseAlpha))
                                        )
                                        Text(
                                            text = "LIVE",
                                            style = MaterialTheme.typography.labelSmall.copy(
                                                fontWeight = FontWeight.ExtraBold,
                                                color = if (isSelected) Color.White else Color.White.copy(alpha = 0.92f),
                                                fontSize = 10.sp,
                                                letterSpacing = 0.9.sp
                                            ),
                                            maxLines = 1
                                        )
                                    }
                                }
                            }
                        }
                    } else {
                        // Realistic 3D Side Buttons (Channels, Categories, Highlights, Saved)
                        val activeNeon = activeAccent
                        val inactiveGrey = Color.White.copy(alpha = 0.72f)

                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .padding(vertical = 2.dp)
                                .clip(RoundedCornerShape(18.dp))
                                .background(
                                    if (isSelected) {
                                        Brush.verticalGradient(
                                            colors = listOf(
                                                activeAccent.copy(alpha = 0.55f),
                                                Color(0xFF061524)
                                            )
                                        )
                                    } else {
                                        Brush.verticalGradient(
                                            colors = listOf(
                                                Color.White.copy(alpha = 0.08f),
                                                Color.Black.copy(alpha = 0.35f)
                                            )
                                        )
                                    }
                                )
                                .clickable { onTabSelected(tab) }
                                .testTag("nav_tab_${tab.name.lowercase()}"),
                            contentAlignment = Alignment.TopCenter
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .padding(bottom = if (isSelected) 1.8.dp else 1.dp)
                                    .clip(RoundedCornerShape(18.dp))
                                    .background(
                                        Brush.verticalGradient(
                                            colors = if (isSelected) {
                                                listOf(
                                                    Color(0xFF14263B),
                                                    Color(0xFF0A1422),
                                                    Color(0xFF060B14)
                                                )
                                            } else {
                                                listOf(
                                                    Color.White.copy(alpha = 0.07f),
                                                    Color.White.copy(alpha = 0.02f),
                                                    Color.Black.copy(alpha = 0.45f)
                                                )
                                            }
                                        )
                                    )
                                    .border(
                                        width = if (isSelected) 1.1.dp else 0.7.dp,
                                        brush = Brush.verticalGradient(
                                            colors = if (isSelected) {
                                                listOf(
                                                    Color.White.copy(alpha = 0.85f),
                                                    activeAccent.copy(alpha = 0.70f),
                                                    activeAccent.copy(alpha = 0.25f)
                                                )
                                            } else {
                                                listOf(
                                                    Color.White.copy(alpha = 0.26f),
                                                    Color.White.copy(alpha = 0.07f)
                                                )
                                            }
                                        ),
                                        shape = RoundedCornerShape(18.dp)
                                    ),
                                contentAlignment = Alignment.Center
                            ) {
                                // Subtle 3D top specular shine
                                Box(
                                    modifier = Modifier
                                        .align(Alignment.TopCenter)
                                        .fillMaxWidth(0.72f)
                                        .height(8.dp)
                                        .clip(RoundedCornerShape(bottomStart = 8.dp, bottomEnd = 8.dp))
                                        .background(
                                            Brush.verticalGradient(
                                                colors = listOf(
                                                    Color.White.copy(alpha = if (isSelected) 0.30f else 0.12f),
                                                    Color.Transparent
                                                )
                                            )
                                        )
                                )
                                Column(
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.Center
                                ) {
                                    Icon(
                                        imageVector = tab.icon,
                                        contentDescription = tab.label,
                                        tint = if (isSelected) activeNeon else inactiveGrey,
                                        modifier = Modifier.size(18.5.dp)
                                    )
                                    Spacer(modifier = Modifier.height(2.dp))
                                    Text(
                                        text = tab.label,
                                        style = MaterialTheme.typography.labelSmall.copy(
                                            fontWeight = if (isSelected) FontWeight.ExtraBold else FontWeight.SemiBold,
                                            color = if (isSelected) Color.White else inactiveGrey,
                                            fontSize = 9.5.sp
                                        ),
                                        maxLines = 1
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}


@Composable
fun MatchCard(
    match: LiveMatch,
    onClick: () -> Unit,
    onFavoriteToggle: () -> Unit = {},
    onStreamSelectClick: () -> Unit = {}
) {
    val team1Visual = remember(match.team1Name, match.team1Code, match.team1FlagUrl, match.isNationalTeam) {
        TeamFlagResolver.resolveForMatch(
            teamName = match.team1Name,
            teamCode = match.team1Code,
            existingFlag = match.team1FlagUrl,
            isNationalTeam = match.isNationalTeam
        )
    }
    val team2Visual = remember(match.team2Name, match.team2Code, match.team2FlagUrl, match.isNationalTeam) {
        TeamFlagResolver.resolveForMatch(
            teamName = match.team2Name,
            teamCode = match.team2Code,
            existingFlag = match.team2FlagUrl,
            isNationalTeam = match.isNationalTeam
        )
    }

    val formattedHeader = remember(match.sport, match.tournament) {
        val raw = match.tournament.trim().uppercase()
        if (raw.contains("|")) {
            raw
        } else {
            val sportPrefix = when (match.sport) {
                SportType.CRICKET -> "CRICKET"
                SportType.FOOTBALL -> "FOOTBALL"
                SportType.BOXING -> "BOXING"
                SportType.RACING -> "MOTORSPORT"
                else -> match.sport.displayName.uppercase()
            }
            "$sportPrefix | ${raw.replace("•", "|")}"
        }
    }

    val initialSeconds = remember(match.id, match.startTimeEpochMs) {
        val now = System.currentTimeMillis()
        if (match.startTimeEpochMs in 1 until now) {
            ((now - match.startTimeEpochMs) / 1000L).coerceIn(60L, 4 * 3600L)
        } else {
            val hash = kotlin.math.abs(match.id.hashCode())
            val h = (hash % 2)
            val m = 15 + (hash % 40)
            val s = 10 + (hash % 49)
            h * 3600L + m * 60L + s
        }
    }

    var liveSeconds by remember(initialSeconds) { mutableStateOf(initialSeconds) }
    LaunchedEffect(match.status, initialSeconds) {
        if (match.status == MatchStatus.LIVE) {
            while (true) {
                kotlinx.coroutines.delay(1000L)
                liveSeconds += 1L
            }
        }
    }

    val liveTimerFormatted = remember(liveSeconds) {
        val hrs = liveSeconds / 3600L
        val mins = (liveSeconds % 3600L) / 60L
        val secs = liveSeconds % 60L
        String.format(Locale.US, "%02d:%02d:%02d", hrs, mins, secs)
    }

    val (upcomingTimeText, upcomingDateText) = remember(match.matchTime, match.startTimeEpochMs) {
        if (match.startTimeEpochMs > 0L) {
            val dhakaTz = TimeZone.getTimeZone("Asia/Dhaka")
            val timeFmt = SimpleDateFormat("hh:mm a", Locale.US).apply { timeZone = dhakaTz }
            val dateFmt = SimpleDateFormat("dd/MM/yyyy", Locale.US).apply { timeZone = dhakaTz }
            val dt = Date(match.startTimeEpochMs)
            Pair(timeFmt.format(dt), dateFmt.format(dt))
        } else {
            val parts = match.matchTime.split("|", "•", ",")
            val timePart = Regex("""\b\d{1,2}:\d{2}\s*(?:AM|PM)\b""", RegexOption.IGNORE_CASE)
                .find(match.matchTime)?.value?.uppercase()
                ?: parts.firstOrNull()?.trim()?.takeIf { it.contains(":") }
                ?: "Scheduled"
            val datePart = Regex("""\b\d{2}/\d{2}/\d{4}\b""")
                .find(match.matchTime)?.value
                ?: Regex("""\b\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\b""").find(match.matchTime)?.value
                ?: match.matchTime.take(16)
            Pair(timePart, datePart)
        }
    }

    val bottomStatusText = remember(match.status, liveTimerFormatted, match.startTimeEpochMs, match.timeOrScore) {
        when (match.status) {
            MatchStatus.LIVE -> liveTimerFormatted
            MatchStatus.UPCOMING -> {
                val now = System.currentTimeMillis()
                if (match.startTimeEpochMs > now) {
                    val diffMin = ((match.startTimeEpochMs - now) / 60_000L).coerceAtLeast(1L)
                    val hrs = diffMin / 60L
                    val mins = diffMin % 60L
                    when {
                        hrs >= 24L -> "Starts in ${hrs / 24L}d ${hrs % 24L}h"
                        hrs > 0L -> "Starts in ${hrs}h ${mins}m"
                        else -> "Starts in ${mins}m"
                    }
                } else if (match.timeOrScore.startsWith("Starts", ignoreCase = true)) {
                    match.timeOrScore
                } else {
                    "Upcoming"
                }
            }
            MatchStatus.FINISHED -> "Finished"
            MatchStatus.UNKNOWN -> "অনির্ধারিত"
        }
    }

    val team1Display = remember(match.team1Name, match.team1Code, team1Visual.countryName) {
        match.team1Name.ifBlank { team1Visual.countryName }.ifBlank { match.team1Code }
    }
    val team2Display = remember(match.team2Name, match.team2Code, team2Visual.countryName) {
        match.team2Name.ifBlank { team2Visual.countryName }.ifBlank { match.team2Code }
    }

    val isLive = match.status == MatchStatus.LIVE

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .mirrorGlassCard(cornerRadius = 18.dp, isLive = isLive)
            .clickable(onClick = onClick)
            .testTag("match_card_${match.id}")
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 7.dp)
        ) {
            // 1. Compact Mirror Glass Header Row: Sport/Tournament Pill + Favourite Star
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .clip(RoundedCornerShape(99.dp))
                        .background(MirrorGlassBg)
                        .border(0.8.dp, MirrorGlassBorder, RoundedCornerShape(99.dp))
                        .padding(horizontal = 7.dp, vertical = 2.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .size(4.5.dp)
                            .clip(CircleShape)
                            .background(if (isLive) LiveRed else CyanAccent)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(
                        text = formattedHeader,
                        style = MaterialTheme.typography.titleSmall.copy(
                            fontWeight = FontWeight.ExtraBold,
                            color = Color.White.copy(alpha = 0.90f),
                            fontSize = 8.5.sp,
                            letterSpacing = 0.25.sp
                        ),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }

                Spacer(modifier = Modifier.width(5.dp))

                IconButton(
                    onClick = onFavoriteToggle,
                    modifier = Modifier
                        .size(20.dp)
                        .clip(CircleShape)
                        .background(
                            if (match.isFavorite) GoldYellow.copy(alpha = 0.20f)
                            else MirrorGlassBg
                        )
                        .border(
                            0.8.dp,
                            if (match.isFavorite) GoldYellow.copy(alpha = 0.65f) else MirrorGlassBorder,
                            CircleShape
                        )
                        .testTag("fav_toggle_${match.id}")
                ) {
                    Icon(
                        imageVector = if (match.isFavorite) Icons.Default.Star else Icons.Outlined.StarBorder,
                        contentDescription = if (match.isFavorite) "Remove from Favourites" else "Add to Favourites",
                        tint = if (match.isFavorite) GoldYellow else Color.White.copy(alpha = 0.80f),
                        modifier = Modifier.size(11.5.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(4.dp))

            // 2. Arena Row: Team 1 | Center VS/LIVE (NO score box) | Team 2
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                // Team 1 Column
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.weight(1f)
                ) {
                    TeamFlagBadge(
                        flagUrl = team1Visual.flagUrl,
                        emoji = team1Visual.emoji,
                        code = match.team1Code.ifBlank { team1Display },
                        teamName = match.team1Name,
                        isNationalTeam = match.isNationalTeam,
                        size = 29.dp
                    )
                    Spacer(modifier = Modifier.height(2.5.dp))
                    Text(
                        text = team1Display,
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.ExtraBold,
                            color = Color.White,
                            fontSize = 10.5.sp
                        ),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center
                    )
                }

                // Center Mirror Glass Hub (LIVE + Timer / VS + Time & Date / FINISHED — no score box)
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(horizontal = 5.dp)
                ) {
                    when (match.status) {
                        MatchStatus.LIVE -> {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(99.dp))
                                    .background(LiveRed.copy(alpha = 0.20f))
                                    .border(0.9.dp, LiveRed, RoundedCornerShape(99.dp))
                                    .padding(horizontal = 6.5.dp, vertical = 1.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(4.5.dp)
                                        .clip(CircleShape)
                                        .background(LiveRed)
                                )
                                Spacer(modifier = Modifier.width(3.dp))
                                Text(
                                    text = "LIVE",
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        fontWeight = FontWeight.ExtraBold,
                                        color = Color.White,
                                        fontSize = 8.sp,
                                        letterSpacing = 0.4.sp
                                    )
                                )
                            }
                            Spacer(modifier = Modifier.height(1.5.dp))
                            Text(
                                text = liveTimerFormatted,
                                style = MaterialTheme.typography.bodySmall.copy(
                                    fontWeight = FontWeight.ExtraBold,
                                    color = CyanAccent,
                                    fontSize = 9.5.sp
                                )
                            )
                        }
                        MatchStatus.UPCOMING -> {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(99.dp))
                                    .background(MirrorGlassBg)
                                    .border(0.8.dp, GoldYellow.copy(alpha = 0.60f), RoundedCornerShape(99.dp))
                                    .padding(horizontal = 7.dp, vertical = 1.dp)
                            ) {
                                Text(
                                    text = "VS",
                                    style = MaterialTheme.typography.labelMedium.copy(
                                        fontWeight = FontWeight.ExtraBold,
                                        color = GoldYellow,
                                        fontSize = 8.5.sp
                                    )
                                )
                            }
                            Spacer(modifier = Modifier.height(1.5.dp))
                            Text(
                                text = upcomingTimeText,
                                style = MaterialTheme.typography.bodyMedium.copy(
                                    fontWeight = FontWeight.ExtraBold,
                                    color = CyanAccent,
                                    fontSize = 9.sp
                                ),
                                textAlign = TextAlign.Center
                            )
                            Text(
                                text = upcomingDateText,
                                style = MaterialTheme.typography.bodySmall.copy(
                                    fontWeight = FontWeight.Medium,
                                    color = Color.White.copy(alpha = 0.68f),
                                    fontSize = 8.sp
                                ),
                                textAlign = TextAlign.Center
                            )
                        }
                        MatchStatus.FINISHED -> {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(99.dp))
                                    .background(MirrorGlassBg)
                                    .border(0.8.dp, MirrorGlassBorder, RoundedCornerShape(99.dp))
                                    .padding(horizontal = 6.dp, vertical = 1.dp)
                            ) {
                                Text(
                                    text = "FINISHED",
                                    style = MaterialTheme.typography.labelSmall.copy(
                                        fontWeight = FontWeight.ExtraBold,
                                        color = Color.White.copy(alpha = 0.75f),
                                        fontSize = 8.sp
                                    )
                                )
                            }
                            Spacer(modifier = Modifier.height(1.5.dp))
                            Text(
                                text = upcomingDateText,
                                style = MaterialTheme.typography.labelSmall.copy(
                                    color = Color.White.copy(alpha = 0.55f),
                                    fontSize = 8.sp
                                ),
                                textAlign = TextAlign.Center
                            )
                        }
                        MatchStatus.UNKNOWN -> {
                            Text(
                                text = "VS",
                                style = MaterialTheme.typography.titleMedium.copy(
                                    fontWeight = FontWeight.ExtraBold,
                                    color = GoldYellow,
                                    fontSize = 10.sp
                                ),
                                textAlign = TextAlign.Center
                            )
                        }
                    }
                }

                // Team 2 Column
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.weight(1f)
                ) {
                    TeamFlagBadge(
                        flagUrl = team2Visual.flagUrl,
                        emoji = team2Visual.emoji,
                        code = match.team2Code.ifBlank { team2Display },
                        teamName = match.team2Name,
                        isNationalTeam = match.isNationalTeam,
                        size = 29.dp
                    )
                    Spacer(modifier = Modifier.height(2.5.dp))
                    Text(
                        text = team2Display,
                        style = MaterialTheme.typography.titleMedium.copy(
                            fontWeight = FontWeight.ExtraBold,
                            color = Color.White,
                            fontSize = 10.5.sp
                        ),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center
                    )
                }
            }

            Spacer(modifier = Modifier.height(4.dp))

            // 3. Mirror Glass Bottom Action Strip (compact)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(MirrorGlassBg)
                    .border(0.8.dp, MirrorGlassBorder, RoundedCornerShape(10.dp))
                    .padding(horizontal = 8.dp, vertical = 3.5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(
                        imageVector = if (isLive) Icons.Default.Sensors else Icons.Default.Schedule,
                        contentDescription = null,
                        tint = if (isLive) LiveRed else CyanAccent,
                        modifier = Modifier.size(10.dp)
                    )
                    Spacer(modifier = Modifier.width(3.5.dp))
                    Text(
                        text = if (isLive) "Live Broadcast Active" else bottomStatusText,
                        style = MaterialTheme.typography.bodySmall.copy(
                            fontWeight = FontWeight.Bold,
                            color = Color.White.copy(alpha = 0.85f),
                            fontSize = 9.sp
                        )
                    )
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier
                        .clip(RoundedCornerShape(99.dp))
                        .background(
                            if (isLive) {
                                Brush.horizontalGradient(colors = listOf(CyanAccent, SkyBlue))
                            } else {
                                Brush.horizontalGradient(
                                    colors = listOf(
                                        Color.White.copy(alpha = 0.08f),
                                        Color.White.copy(alpha = 0.04f)
                                    )
                                )
                            }
                        )
                        .border(
                            width = 0.8.dp,
                            color = if (isLive) Color.Transparent else MirrorGlassBorder,
                            shape = RoundedCornerShape(99.dp)
                        )
                        .clickable(onClick = onStreamSelectClick)
                        .padding(horizontal = 7.5.dp, vertical = 2.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.PlayArrow,
                        contentDescription = null,
                        tint = if (isLive) Color.Black else CyanAccent,
                        modifier = Modifier.size(10.dp)
                    )
                    Spacer(modifier = Modifier.width(2.dp))
                    Text(
                        text = if (isLive) "WATCH LIVE" else "SERVERS",
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontWeight = FontWeight.ExtraBold,
                            color = if (isLive) Color.Black else CyanAccent,
                            fontSize = 8.sp,
                            letterSpacing = 0.25.sp
                        )
                    )
                }
            }
        }
    }
}

@Composable
fun TeamFlagBadge(
    flag: String = "",
    code: String = "",
    flagUrl: String = flag,
    emoji: String = "",
    teamName: String = "",
    isNationalTeam: Boolean = true,
    size: Dp = 30.dp
) {
    val context = LocalContext.current
    val effectiveIsNational = remember(teamName, code, isNationalTeam) {
        isNationalTeam || TeamFlagResolver.isRecognizedNationalTeam(teamName, code)
    }
    val resolved = remember(flag, code, flagUrl, emoji, teamName, effectiveIsNational) {
        val lookupVisual = TeamFlagResolver.resolveForMatch(
            teamName = teamName.ifBlank { code },
            teamCode = code,
            existingFlag = flagUrl.ifBlank { flag },
            isNationalTeam = effectiveIsNational
        )
        val primary = TeamFlagResolver.sanitizeFlagOrLogoUrl(flagUrl.ifBlank { flag }).let { raw ->
            if (raw.isNotBlank() && !raw.endsWith(".svg", ignoreCase = true)) raw else lookupVisual.flagUrl
        }
        val secondary = if (lookupVisual.flagUrl.isNotBlank() && lookupVisual.flagUrl != primary) {
            lookupVisual.flagUrl
        } else {
            lookupVisual.fallbackFlagUrl
        }
        TeamFlagResolver.TeamVisual(
            code = code.ifBlank { lookupVisual.code },
            flagUrl = primary,
            emoji = emoji.ifBlank { lookupVisual.emoji },
            countryName = lookupVisual.countryName,
            fallbackFlagUrl = secondary
        )
    }

    val isMotoGp = code.equals("MotoGP", ignoreCase = true) || teamName.contains("MotoGP", ignoreCase = true)
    val badgeCorner = (size.value * 0.33f).dp

    if (isMotoGp && resolved.flagUrl.isBlank()) {
        Box(
            modifier = Modifier
                .size(size)
                .clip(RoundedCornerShape(badgeCorner))
                .background(MirrorGlassBg)
                .border(1.dp, MirrorGlassBorder, RoundedCornerShape(badgeCorner)),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = "MGP",
                style = MaterialTheme.typography.titleSmall.copy(
                    fontWeight = FontWeight.ExtraBold,
                    color = CyanAccent,
                    fontSize = 9.sp,
                    letterSpacing = (-0.5).sp
                )
            )
        }
    } else {
        var useFallbackUrl by remember(resolved.flagUrl, resolved.fallbackFlagUrl) { mutableStateOf(false) }
        var imageLoadFailed by remember(resolved.flagUrl, resolved.fallbackFlagUrl) { mutableStateOf(false) }

        val activeRemoteUrl = if (useFallbackUrl && resolved.fallbackFlagUrl.isNotBlank()) {
            resolved.fallbackFlagUrl
        } else {
            resolved.flagUrl
        }
        val hasRemoteUrl = (activeRemoteUrl.startsWith("http://", ignoreCase = true) ||
            activeRemoteUrl.startsWith("https://", ignoreCase = true)) && !imageLoadFailed

        val imageRequest = remember(context, activeRemoteUrl) {
            if (activeRemoteUrl.isNotBlank()) {
                ImageRequest.Builder(context)
                    .data(activeRemoteUrl)
                    .addHeader(
                        "User-Agent",
                        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
                    )
                    .crossfade(true)
                    .build()
            } else {
                null
            }
        }

        Box(
            modifier = Modifier
                .size(size)
                .clip(RoundedCornerShape(badgeCorner))
                .background(
                    Brush.radialGradient(
                        colors = listOf(
                            Color.White.copy(alpha = 0.10f),
                            MirrorGlassBg
                        )
                    )
                )
                .border(
                    width = 1.dp,
                    brush = Brush.verticalGradient(
                        colors = listOf(
                            MirrorGlassInsetTop,
                            MirrorGlassBorder
                        )
                    ),
                    shape = RoundedCornerShape(badgeCorner)
                ),
            contentAlignment = Alignment.Center
        ) {
            if (!hasRemoteUrl) {
                if (effectiveIsNational && resolved.emoji.isNotBlank() && resolved.emoji != "🏳️") {
                    Text(text = resolved.emoji, fontSize = 13.5.sp)
                } else {
                    Text(
                        text = resolved.code.take(3).uppercase(),
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontWeight = FontWeight.ExtraBold,
                            color = CyanAccent,
                            fontSize = 8.5.sp
                        )
                    )
                }
            }

            if (hasRemoteUrl && imageRequest != null) {
                AsyncImage(
                    model = imageRequest,
                    contentDescription = teamName.ifBlank { resolved.code },
                    contentScale = if (effectiveIsNational) ContentScale.Crop else ContentScale.Fit,
                    onError = {
                        if (!useFallbackUrl && resolved.fallbackFlagUrl.isNotBlank() && resolved.fallbackFlagUrl != resolved.flagUrl) {
                            useFallbackUrl = true
                        } else {
                            imageLoadFailed = true
                        }
                    },
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(if (effectiveIsNational) 0.dp else 3.dp)
                        .clip(RoundedCornerShape(badgeCorner))
                )
            }
        }
    }
}

@Composable
fun PulsingLiveBadge() {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(LiveRed.copy(alpha = 0.16f))
            .padding(horizontal = 8.dp, vertical = 3.dp)
    ) {
        Text(
            text = "LIVE",
            style = MaterialTheme.typography.labelSmall.copy(
                fontWeight = FontWeight.ExtraBold,
                color = LiveRed,
                fontSize = 10.sp
            )
        )
    }
}

@Composable
fun UpcomingBadge() {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(SkyBlue.copy(alpha = 0.16f))
            .padding(horizontal = 8.dp, vertical = 3.dp)
    ) {
        Text(
            text = "UPCOMING",
            style = MaterialTheme.typography.labelSmall.copy(
                fontWeight = FontWeight.ExtraBold,
                color = SkyBlue,
                fontSize = 10.sp
            )
        )
    }
}

@Composable
fun FinishedBadge() {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(6.dp))
            .background(NavySurfaceVariant)
            .padding(horizontal = 8.dp, vertical = 3.dp)
    ) {
        Text(
            text = "FINISHED",
            style = MaterialTheme.typography.labelSmall.copy(
                fontWeight = FontWeight.Bold,
                color = TextSecondary,
                fontSize = 10.sp
            )
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MultipleStreamsModalDialog(
    streams: List<StreamSource>,
    currentSelectedStream: StreamSource? = null,
    match: LiveMatch? = null,
    matchTitle: String? = null,
    matchTournament: String? = null,
    matchStatus: String? = null,
    isLoadingStreams: Boolean = false,
    matchDetailState: com.example.data.crex.CrexMatchDetailState? = null,
    approvedHighlightUrl: String? = null,
    matchedHighlightItem: com.example.data.model.HighlightItem? = null,
    broadcastChannels: List<String> = emptyList(),
    onWatchHighlight: ((String) -> Unit)? = null,
    onWatchHighlightItem: ((com.example.data.model.HighlightItem) -> Unit)? = null,
    onToggleFavorite: (() -> Unit)? = null,
    onRefreshDetail: (() -> Unit)? = null,
    onStreamSelected: (StreamSource) -> Unit,
    onDismiss: () -> Unit
) {
    val enabledStreams = remember(streams) {
        streams
            .filter { s ->
                val cleanUrl = com.example.security.SecurityVault
                    .decryptStreamPayload(s.url)
                    .substringBefore("|")
                    .trim()
                s.isEnabled &&
                    cleanUrl.isNotBlank() &&
                    (cleanUrl.startsWith("http://", ignoreCase = true) || cleanUrl.startsWith("https://", ignoreCase = true)) &&
                    !cleanUrl.endsWith(".txt", ignoreCase = true) &&
                    !cleanUrl.contains("workers.dev/?q=", ignoreCase = true)
            }
            .sortedWith(
                compareBy<StreamSource> { it.isBackup }
                    .thenBy { it.priorityOrder }
            )
    }

    val isUpcomingMatch = match?.status == MatchStatus.UPCOMING ||
        match?.status == MatchStatus.UNKNOWN ||
        matchStatus.equals("UPCOMING", ignoreCase = true)
    val isFinishedMatch = match?.status == MatchStatus.FINISHED ||
        matchStatus.equals("FINISHED", ignoreCase = true)

    var nowEpochMs by remember { mutableStateOf(System.currentTimeMillis()) }
    LaunchedEffect(isUpcomingMatch, match?.startTimeEpochMs) {
        if (isUpcomingMatch && (match?.startTimeEpochMs ?: 0L) > 0L) {
            while (true) {
                kotlinx.coroutines.delay(1000L)
                nowEpochMs = System.currentTimeMillis()
            }
        }
    }

    val countdownText = remember(nowEpochMs, match?.startTimeEpochMs) {
        val startMs = match?.startTimeEpochMs ?: 0L
        val remainingSec = ((startMs - nowEpochMs) / 1000L).coerceAtLeast(0L)
        if (startMs <= 0L || remainingSec <= 0L) {
            "Starting Soon"
        } else {
            val days = remainingSec / 86400L
            val hrs = (remainingSec % 86400L) / 3600L
            val mins = (remainingSec % 3600L) / 60L
            val secs = remainingSec % 60L
            if (days > 0L) {
                String.format(Locale.US, "%dd : %02dh : %02dm : %02ds", days, hrs, mins, secs)
            } else {
                String.format(Locale.US, "%02dh : %02dm : %02ds", hrs, mins, secs)
            }
        }
    }

    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = Color(0xEC020308),
        scrimColor = Color.Black.copy(alpha = 0.82f),
        shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
        dragHandle = {
            Box(
                modifier = Modifier
                    .padding(top = 8.dp, bottom = 2.dp)
                    .width(38.dp)
                    .height(3.5.dp)
                    .clip(RoundedCornerShape(99.dp))
                    .background(Color.White.copy(alpha = 0.30f))
            )
        }
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(
                    Brush.verticalGradient(
                        colors = listOf(
                            Color.White.copy(alpha = 0.05f),
                            Color.White.copy(alpha = 0.01f)
                        )
                    )
                )
                .navigationBarsPadding()
                .padding(horizontal = 14.dp, vertical = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f)
                ) {
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .background(MirrorGlassBg)
                            .border(
                                1.dp,
                                when {
                                    isUpcomingMatch -> GoldYellow.copy(alpha = 0.65f)
                                    isFinishedMatch -> SkyBlue.copy(alpha = 0.65f)
                                    else -> CyanAccent.copy(alpha = 0.45f)
                                },
                                RoundedCornerShape(10.dp)
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = when {
                                isUpcomingMatch -> Icons.Default.Schedule
                                isFinishedMatch -> Icons.Default.PlayCircle
                                else -> Icons.Default.Sensors
                            },
                            contentDescription = null,
                            tint = when {
                                isUpcomingMatch -> GoldYellow
                                isFinishedMatch -> SkyBlue
                                else -> CyanAccent
                            },
                            modifier = Modifier.size(17.dp)
                        )
                    }
                    Spacer(modifier = Modifier.width(10.dp))
                    Column {
                        Text(
                            text = when {
                                isUpcomingMatch -> "UPCOMING MATCH SCHEDULE"
                                isFinishedMatch -> "MATCH COMPLETED"
                                else -> "STREAM LAUNCHPAD"
                            },
                            style = MaterialTheme.typography.titleMedium.copy(
                                fontWeight = FontWeight.ExtraBold,
                                color = Color.White,
                                fontSize = 13.5.sp,
                                letterSpacing = 0.4.sp
                            )
                        )
                        Text(
                            text = matchTitle?.takeIf { it.isNotBlank() } ?: "Select a high-speed FHD server",
                            style = MaterialTheme.typography.bodySmall.copy(
                                color = if (isUpcomingMatch) GoldYellow else CyanAccent,
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 10.5.sp
                            ),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                // 3D Spherical Glass Close Button
                Box(
                    modifier = Modifier
                        .size(28.dp)
                        .clip(CircleShape)
                        .background(
                            Brush.radialGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = 0.24f),
                                    Color(0xFF162235).copy(alpha = 0.75f),
                                    Color(0xFF050811).copy(alpha = 0.95f)
                                )
                            )
                        )
                        .border(
                            0.9.dp,
                            Brush.verticalGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = 0.55f),
                                    CyanAccent.copy(alpha = 0.25f)
                                )
                            ),
                            CircleShape
                        )
                        .clickable(onClick = onDismiss),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Default.Close,
                        contentDescription = "Close",
                        tint = Color.White,
                        modifier = Modifier.size(14.dp)
                    )
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            // Team vs Team Header Banner inside Modal when match is present
            if (match != null && (isUpcomingMatch || isFinishedMatch)) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .mirrorGlassCard(cornerRadius = 16.dp)
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier.weight(1f)
                            ) {
                                TeamFlagBadge(
                                    flag = match.team1FlagUrl,
                                    code = match.team1Code,
                                    teamName = match.team1Name,
                                    isNationalTeam = match.isNationalTeam,
                                    size = 30.dp
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = match.team1Name,
                                    style = MaterialTheme.typography.bodyMedium.copy(
                                        fontWeight = FontWeight.Bold,
                                        color = Color.White,
                                        fontSize = 11.sp
                                    ),
                                    textAlign = TextAlign.Center,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }

                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier.padding(horizontal = 8.dp)
                            ) {
                                if (isUpcomingMatch) {
                                    UpcomingBadge()
                                } else {
                                    FinishedBadge()
                                }
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = "VS",
                                    style = MaterialTheme.typography.titleMedium.copy(
                                        fontWeight = FontWeight.ExtraBold,
                                        color = CyanAccent,
                                        fontSize = 11.5.sp
                                    )
                                )
                            }

                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                modifier = Modifier.weight(1f)
                            ) {
                                TeamFlagBadge(
                                    flag = match.team2FlagUrl,
                                    code = match.team2Code,
                                    teamName = match.team2Name,
                                    isNationalTeam = match.isNationalTeam,
                                    size = 30.dp
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = match.team2Name,
                                    style = MaterialTheme.typography.bodyMedium.copy(
                                        fontWeight = FontWeight.Bold,
                                        color = Color.White,
                                        fontSize = 11.sp
                                    ),
                                    textAlign = TextAlign.Center,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }

                        if (isUpcomingMatch) {
                            Spacer(modifier = Modifier.height(8.dp))
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MirrorGlassBg)
                                    .border(0.8.dp, GoldYellow.copy(alpha = 0.45f), RoundedCornerShape(10.dp))
                                    .padding(vertical = 7.dp, horizontal = 10.dp),
                                contentAlignment = Alignment.Center
                            ) {
                                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                    Text(
                                        text = "MATCH STARTS IN",
                                        style = MaterialTheme.typography.labelSmall.copy(
                                            color = TextSecondary,
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 8.5.sp,
                                            letterSpacing = 1.sp
                                        )
                                    )
                                    Spacer(modifier = Modifier.height(2.dp))
                                    Text(
                                        text = countdownText,
                                        style = MaterialTheme.typography.headlineSmall.copy(
                                            color = GoldYellow,
                                            fontWeight = FontWeight.ExtraBold,
                                            fontSize = 16.5.sp,
                                            letterSpacing = 0.8.sp
                                        )
                                    )
                                    if (match.matchTime.isNotBlank()) {
                                        Spacer(modifier = Modifier.height(2.dp))
                                        Text(
                                            text = "Kickoff: ${match.matchTime} (BD Time)",
                                            style = MaterialTheme.typography.labelSmall.copy(
                                                color = CyanAccent,
                                                fontWeight = FontWeight.SemiBold,
                                                fontSize = 10.sp
                                            )
                                        )
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.height(6.dp))
                            Text(
                                text = "এই ম্যাচটি এখনো শুরু হয়নি। খেলা শুরুর ১৫-৩০ মিনিট আগে লাইভ স্ট্রিম সার্ভার অটোমেটিক চালু হবে।",
                                style = MaterialTheme.typography.bodySmall.copy(
                                    color = Color.White.copy(alpha = 0.75f),
                                    fontSize = 10.5.sp
                                ),
                                textAlign = TextAlign.Center
                            )

                            if (onToggleFavorite != null) {
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    onClick = onToggleFavorite,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(34.dp),
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 0.dp),
                                    shape = RoundedCornerShape(99.dp),
                                    border = ButtonDefaults.outlinedButtonBorder.copy(
                                        brush = Brush.verticalGradient(
                                            colors = listOf(
                                                Color.White.copy(alpha = 0.75f),
                                                if (match.isFavorite) GoldYellow else CyanAccent
                                            )
                                        )
                                    ),
                                    colors = ButtonDefaults.outlinedButtonColors(
                                        containerColor = if (match.isFavorite) GoldYellow.copy(alpha = 0.16f) else MirrorGlassBg
                                    )
                                ) {
                                    Icon(
                                        Icons.Default.Star,
                                        contentDescription = null,
                                        tint = if (match.isFavorite) GoldYellow else CyanAccent,
                                        modifier = Modifier.size(14.dp)
                                    )
                                    Spacer(modifier = Modifier.width(5.dp))
                                    Text(
                                        text = if (match.isFavorite) "Saved in Favourites ⭐" else "Add to Favourites / Remind Me",
                                        color = if (match.isFavorite) GoldYellow else CyanAccent,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 11.sp
                                    )
                                }
                            }
                        } else if (isFinishedMatch) {
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = "এই ম্যাচটি সমাপ্ত হয়েছে। লাইভ স্ট্রিমিং বন্ধ রয়েছে।",
                                style = MaterialTheme.typography.bodySmall.copy(
                                    color = Color.White.copy(alpha = 0.75f),
                                    fontSize = 11.sp
                                ),
                                textAlign = TextAlign.Center
                            )
                        }
                    }
                }
                Spacer(modifier = Modifier.height(8.dp))
            }

            if (isFinishedMatch) {
                if (matchedHighlightItem != null && onWatchHighlightItem != null) {
                    Button(
                        onClick = {
                            onDismiss()
                            onWatchHighlightItem(matchedHighlightItem)
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(38.dp)
                            .testTag("watch_matched_highlight_button"),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                        shape = RoundedCornerShape(99.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = GoldYellow,
                            contentColor = Color.Black
                        )
                    ) {
                        Icon(
                            Icons.Default.PlayCircle,
                            contentDescription = "Watch Highlight",
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Watch Match Highlights (FHD)",
                            style = MaterialTheme.typography.labelLarge.copy(
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 11.5.sp
                            )
                        )
                    }
                } else if (!approvedHighlightUrl.isNullOrBlank() && onWatchHighlight != null) {
                    Button(
                        onClick = {
                            onWatchHighlight(approvedHighlightUrl)
                            onDismiss()
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(38.dp)
                            .testTag("watch_highlight_button"),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                        shape = RoundedCornerShape(99.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = GoldYellow,
                            contentColor = Color.Black
                        )
                    ) {
                        Icon(
                            Icons.Default.PlayCircle,
                            contentDescription = "Watch Highlight",
                            modifier = Modifier.size(16.dp)
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = "Watch Official Highlight",
                            style = MaterialTheme.typography.labelLarge.copy(
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 11.5.sp
                            )
                        )
                    }
                }
            } else if (isUpcomingMatch) {
                if (enabledStreams.isNotEmpty()) {
                    Text(
                        text = "PRE-MATCH SERVERS AVAILABLE",
                        style = MaterialTheme.typography.labelSmall.copy(
                            color = CyanAccent,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 9.5.sp,
                            letterSpacing = 0.8.sp
                        ),
                        modifier = Modifier
                            .align(Alignment.Start)
                            .padding(bottom = 6.dp)
                    )
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 200.dp)
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        enabledStreams.forEach { stream ->
                            val isSelected = currentSelectedStream?.id == stream.id
                            StreamItemButton(
                                stream = stream,
                                isSelected = isSelected,
                                onClick = {
                                    onStreamSelected(stream)
                                    onDismiss()
                                }
                            )
                        }
                    }
                }
            } else {
                if (isLoadingStreams && enabledStreams.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .mirrorGlassCard(cornerRadius = 14.dp)
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center
                        ) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(16.dp),
                                color = CyanAccent,
                                strokeWidth = 2.dp
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                text = "Decrypting live FHD servers...",
                                style = MaterialTheme.typography.bodyMedium.copy(
                                    color = Color.White,
                                    fontWeight = FontWeight.SemiBold,
                                    fontSize = 11.5.sp
                                )
                            )
                        }
                    }
                } else if (enabledStreams.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .mirrorGlassCard(cornerRadius = 14.dp)
                    ) {
                        Text(
                            text = "No active stream servers are currently online for this event.",
                            style = MaterialTheme.typography.bodyMedium.copy(
                                color = Color.White.copy(alpha = 0.75f),
                                fontSize = 11.5.sp
                            ),
                            textAlign = TextAlign.Center,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp)
                        )
                    }
                } else {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 280.dp)
                            .verticalScroll(rememberScrollState()),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        enabledStreams.forEach { stream ->
                            val isSelected = currentSelectedStream?.id == stream.id
                            StreamItemButton(
                                stream = stream,
                                isSelected = isSelected,
                                onClick = {
                                    onStreamSelected(stream)
                                    onDismiss()
                                }
                            )
                        }
                    }
                }

                if (!approvedHighlightUrl.isNullOrBlank() && onWatchHighlight != null) {
                    Spacer(modifier = Modifier.height(8.dp))
                    Button(
                        onClick = {
                            onWatchHighlight(approvedHighlightUrl)
                            onDismiss()
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(35.dp)
                            .testTag("watch_highlight_button"),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 0.dp),
                        shape = RoundedCornerShape(99.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = GoldYellow.copy(alpha = 0.18f),
                            contentColor = GoldYellow
                        )
                    ) {
                        Icon(
                            Icons.Default.PlayCircle,
                            contentDescription = "Watch Highlight",
                            modifier = Modifier.size(14.dp)
                        )
                        Spacer(modifier = Modifier.width(5.dp))
                        Text(
                            text = "Watch Official Highlight",
                            style = MaterialTheme.typography.labelLarge.copy(
                                fontWeight = FontWeight.Bold,
                                fontSize = 11.sp
                            )
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))
        }
    }
}

@Composable
fun StreamItemButton(
    stream: StreamSource,
    isSelected: Boolean,
    onClick: () -> Unit
) {
    val accentColor = if (isSelected) LiveGreen else CyanAccent
    val shape = RoundedCornerShape(99.dp)

    // Exact same Realistic 3D Capsule design as All / Cricket / Football buttons
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(36.dp)
            .clip(shape)
            .background(
                Brush.verticalGradient(
                    colors = if (isSelected) {
                        listOf(
                            Color.White.copy(alpha = 0.28f),
                            accentColor.copy(alpha = 0.28f),
                            Color(0xFF060D1A).copy(alpha = 0.85f),
                            accentColor.copy(alpha = 0.24f)
                        )
                    } else {
                        listOf(
                            Color.White.copy(alpha = 0.15f),
                            Color.White.copy(alpha = 0.05f),
                            Color(0xFF050811).copy(alpha = 0.88f),
                            Color.White.copy(alpha = 0.07f)
                        )
                    }
                )
            )
            .border(
                width = if (isSelected) 1.25.dp else 0.95.dp,
                brush = Brush.verticalGradient(
                    colors = if (isSelected) {
                        listOf(
                            Color.White.copy(alpha = 0.90f),
                            accentColor,
                            accentColor.copy(alpha = 0.75f)
                        )
                    } else {
                        listOf(
                            Color.White.copy(alpha = 0.38f),
                            Color.White.copy(alpha = 0.14f),
                            CyanAccent.copy(alpha = 0.20f)
                        )
                    }
                ),
                shape = shape
            )
            .clickable(onClick = onClick)
            .testTag("stream_option_${stream.name.lowercase().replace(" ", "_")}"),
        contentAlignment = Alignment.Center
    ) {
        // 3D Convex Glass Specular Top Gloss + Bottom Neon LED Filament
        Canvas(modifier = Modifier.matchParentSize()) {
            drawRoundRect(
                brush = Brush.verticalGradient(
                    colors = listOf(
                        Color.White.copy(alpha = if (isSelected) 0.26f else 0.14f),
                        Color.Transparent
                    )
                ),
                topLeft = Offset(size.width * 0.04f, 1.dp.toPx()),
                size = Size(size.width * 0.92f, size.height * 0.44f),
                cornerRadius = CornerRadius(size.height, size.height)
            )
            drawLine(
                brush = Brush.horizontalGradient(
                    colors = listOf(
                        Color.Transparent,
                        accentColor.copy(alpha = if (isSelected) 0.95f else 0.45f),
                        if (isSelected) Color.White else accentColor.copy(alpha = 0.65f),
                        accentColor.copy(alpha = if (isSelected) 0.95f else 0.45f),
                        Color.Transparent
                    )
                ),
                start = Offset(size.width * 0.18f, size.height - 1.2.dp.toPx()),
                end = Offset(size.width * 0.82f, size.height - 1.2.dp.toPx()),
                strokeWidth = if (isSelected) 2.dp.toPx() else 1.2.dp.toPx(),
                cap = StrokeCap.Round
            )
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 6.dp, end = 8.dp, top = 2.dp, bottom = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.weight(1f)
            ) {
                // 3D Spherical Glossy Play Orb (matches All/Cricket/Football left sphere)
                Box(
                    modifier = Modifier
                        .size(24.dp)
                        .clip(CircleShape)
                        .background(
                            Brush.radialGradient(
                                colors = if (isSelected) {
                                    listOf(
                                        Color.White.copy(alpha = 0.48f),
                                        accentColor.copy(alpha = 0.45f),
                                        Color(0xFF040914).copy(alpha = 0.92f)
                                    )
                                } else {
                                    listOf(
                                        Color.White.copy(alpha = 0.26f),
                                        CyanAccent.copy(alpha = 0.25f),
                                        Color(0xFF050811).copy(alpha = 0.95f)
                                    )
                                }
                            )
                        )
                        .border(
                            width = 0.9.dp,
                            brush = Brush.verticalGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = if (isSelected) 0.85f else 0.50f),
                                    accentColor
                                )
                            ),
                            shape = CircleShape
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Default.PlayArrow,
                        contentDescription = null,
                        tint = if (isSelected) LiveGreen else CyanAccent,
                        modifier = Modifier.size(14.dp)
                    )
                    // 3D Spherical Lens Catchlight Dot at Top-Left
                    Canvas(modifier = Modifier.fillMaxSize()) {
                        drawCircle(
                            brush = Brush.radialGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = 0.55f),
                                    Color.Transparent
                                ),
                                center = Offset(size.width * 0.32f, size.height * 0.26f),
                                radius = size.minDimension * 0.32f
                            ),
                            radius = size.minDimension * 0.32f,
                            center = Offset(size.width * 0.32f, size.height * 0.26f)
                        )
                    }
                }

                Spacer(modifier = Modifier.width(8.dp))

                Text(
                    text = stream.name,
                    style = MaterialTheme.typography.titleMedium.copy(
                        fontWeight = FontWeight.ExtraBold,
                        color = Color.White,
                        fontSize = 11.sp
                    ),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Spacer(modifier = Modifier.width(8.dp))

            QualityBadge(quality = stream.quality, isSelected = isSelected)
        }
    }
}

@Composable
fun QualityBadge(quality: String, isSelected: Boolean = false) {
    val label = when {
        quality.uppercase().contains("4K") -> "4K"
        quality.uppercase().contains("FHD") || quality.contains("1080") -> "FHD"
        quality.uppercase().contains("SD") || quality.contains("480") -> "SD"
        else -> "HD"
    }
    val accentColor = if (isSelected) LiveGreen else CyanAccent

    // 3D Beveled Pill Badge matching the right-side counter badge on All/Cricket/Football
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(99.dp))
            .background(
                Brush.verticalGradient(
                    colors = if (isSelected) {
                        listOf(
                            Color.White.copy(alpha = 0.38f),
                            accentColor,
                            accentColor.copy(alpha = 0.85f)
                        )
                    } else {
                        listOf(
                            accentColor.copy(alpha = 0.36f),
                            Color(0xFF09101D).copy(alpha = 0.90f)
                        )
                    }
                )
            )
            .border(
                width = 0.85.dp,
                brush = Brush.verticalGradient(
                    colors = listOf(
                        Color.White.copy(alpha = if (isSelected) 0.85f else 0.45f),
                        accentColor.copy(alpha = 0.70f)
                    )
                ),
                shape = RoundedCornerShape(99.dp)
            )
            .padding(horizontal = 7.dp, vertical = 1.5.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall.copy(
                color = if (isSelected) Color(0xFF030B14) else Color.White,
                fontWeight = FontWeight.ExtraBold,
                fontSize = 8.5.sp
            )
        )
    }
}


