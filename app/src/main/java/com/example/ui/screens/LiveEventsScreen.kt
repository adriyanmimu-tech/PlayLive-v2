package com.example.ui.screens

import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.LiveTv
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Sensors
import kotlinx.coroutines.delay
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
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.Image
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Star
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.example.R
import com.example.data.crex.CrexDashboardState
import com.example.data.model.LiveMatch
import com.example.data.model.MatchStatus
import com.example.data.model.SportType
import com.example.data.util.TeamFlagResolver
import com.example.ui.components.MatchCard
import com.example.ui.components.TeamFlagBadge
import com.example.ui.theme.*
import kotlin.math.cos
import kotlin.math.sin

@Composable
fun LiveEventsScreen(
    matches: List<LiveMatch>,
    crexState: CrexDashboardState = CrexDashboardState(),
    selectedSport: SportType,
    onSportSelect: (SportType) -> Unit,
    selectedStatus: MatchStatus?,
    onStatusSelect: (MatchStatus?) -> Unit,
    onManualRefresh: () -> Unit = {},
    onMatchClick: (LiveMatch) -> Unit,
    onFavoriteToggle: (String) -> Unit,
    onStreamSelectClick: (LiveMatch) -> Unit,
    searchQuery: String = "",
    onSearchQueryChange: (String) -> Unit = {},
    showHeroBanner: Boolean = true
) {
    val totalCount = matches.size
    val cricketCount = remember(matches) { matches.count { it.sport == SportType.CRICKET } }
    val footballCount = remember(matches) { matches.count { it.sport == SportType.FOOTBALL } }
    val boxingCount = remember(matches) { matches.count { it.sport == SportType.BOXING } }
    val basketballCount = remember(matches) { matches.count { it.sport == SportType.BASKETBALL } }
    val racingCount = remember(matches) { matches.count { it.sport == SportType.RACING } }
    val tennisCount = remember(matches) { matches.count { it.sport == SportType.TENNIS } }

    val sportFilteredMatches = remember(matches, selectedSport, searchQuery) {
        matches.filter { match ->
            val sportMatches = when (selectedSport) {
                SportType.ALL -> true
                else -> match.sport == selectedSport
            }
            val queryMatches = if (searchQuery.isBlank()) true else {
                match.team1Name.contains(searchQuery, ignoreCase = true) ||
                    match.team2Name.contains(searchQuery, ignoreCase = true) ||
                    match.team1Code.contains(searchQuery, ignoreCase = true) ||
                    match.team2Code.contains(searchQuery, ignoreCase = true) ||
                    match.tournament.contains(searchQuery, ignoreCase = true)
            }
            sportMatches && queryMatches
        }
    }

    val allStatusCount = sportFilteredMatches.size
    val liveStatusCount = remember(sportFilteredMatches) {
        sportFilteredMatches.count { it.status == MatchStatus.LIVE }
    }
    val upcomingStatusCount = remember(sportFilteredMatches) {
        sportFilteredMatches.count { it.status == MatchStatus.UPCOMING || it.status == MatchStatus.UNKNOWN }
    }
    val finishedStatusCount = remember(sportFilteredMatches) {
        sportFilteredMatches.count { it.status == MatchStatus.FINISHED }
    }

    val filteredMatches = remember(sportFilteredMatches, selectedStatus) {
        when (selectedStatus) {
            null -> sportFilteredMatches
            MatchStatus.UPCOMING -> sportFilteredMatches.filter {
                it.status == MatchStatus.UPCOMING || it.status == MatchStatus.UNKNOWN
            }
            else -> sportFilteredMatches.filter { it.status == selectedStatus }
        }
    }

    // Featured Hero Cover matches: combine all LIVE + Hot Cricket & Football matches (interleaved) so the slider always has multiple hot matches sliding one after another
    val spotlightLiveMatches = remember(matches, selectedSport) {
        val pool = when (selectedSport) {
            SportType.CRICKET -> matches.filter { it.sport == SportType.CRICKET }
            SportType.FOOTBALL -> matches.filter { it.sport == SportType.FOOTBALL }
            else -> matches.filter {
                it.sport == SportType.CRICKET || it.sport == SportType.FOOTBALL
            }.ifEmpty { matches }
        }

        fun interleaveBySport(list: List<LiveMatch>): List<LiveMatch> {
            val cricket = list.filter { it.sport == SportType.CRICKET }
            val football = list.filter { it.sport == SportType.FOOTBALL }
            val others = list.filter { it.sport != SportType.CRICKET && it.sport != SportType.FOOTBALL }
            val combined = mutableListOf<LiveMatch>()
            val maxLen = maxOf(cricket.size, football.size, others.size)
            for (i in 0 until maxLen) {
                if (i < cricket.size) combined.add(cricket[i])
                if (i < football.size) combined.add(football[i])
                if (i < others.size) combined.add(others[i])
            }
            return combined
        }

        val pinnedFirst = pool.filter { it.isPinned }.sortedByDescending { it.pinnedAtEpochMs }
        val liveInterleaved = interleaveBySport(pool.filter { !it.isPinned && it.status == MatchStatus.LIVE })
        val upcomingHotInterleaved = interleaveBySport(
            pool.filter { !it.isPinned && (it.status == MatchStatus.UPCOMING || it.status == MatchStatus.UNKNOWN) }
        )
        val finishedInterleaved = interleaveBySport(pool.filter { !it.isPinned && it.status == MatchStatus.FINISHED })

        (pinnedFirst + liveInterleaved + upcomingHotInterleaved + finishedInterleaved)
            .distinctBy { "${it.sport.name}_${it.id}" }
            .take(10)
    }

    val isCrexLoading = crexState.liveState.isLoading ||
        crexState.upcomingState.isLoading ||
        crexState.finishedState.isLoading

    val isServingStaleCache = remember(filteredMatches, crexState) {
        filteredMatches.any { it.isStale } ||
            crexState.liveState.isStale ||
            crexState.upcomingState.isStale ||
            crexState.finishedState.isStale
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Transparent)
    ) {
        // 1. Sleek Transparent Glass Sport Filter Dock (All, Cricket, Football, etc.)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 10.dp, vertical = 5.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            SportIconTopCard(
                sportType = SportType.ALL,
                badgeCount = totalCount,
                isSelected = selectedSport == SportType.ALL,
                showTextLabel = true,
                label = "All",
                onClick = { onSportSelect(SportType.ALL) }
            )

            SportIconTopCard(
                sportType = SportType.CRICKET,
                badgeCount = cricketCount,
                isSelected = selectedSport == SportType.CRICKET,
                showTextLabel = true,
                label = "Cricket",
                onClick = {
                    onSportSelect(if (selectedSport == SportType.CRICKET) SportType.ALL else SportType.CRICKET)
                }
            )

            SportIconTopCard(
                sportType = SportType.FOOTBALL,
                badgeCount = footballCount,
                isSelected = selectedSport == SportType.FOOTBALL,
                showTextLabel = true,
                label = "Football",
                onClick = {
                    onSportSelect(if (selectedSport == SportType.FOOTBALL) SportType.ALL else SportType.FOOTBALL)
                }
            )

            if (tennisCount > 0) {
                SportIconTopCard(
                    sportType = SportType.TENNIS,
                    badgeCount = tennisCount,
                    isSelected = selectedSport == SportType.TENNIS,
                    showTextLabel = true,
                    label = "Tennis",
                    onClick = {
                        onSportSelect(if (selectedSport == SportType.TENNIS) SportType.ALL else SportType.TENNIS)
                    }
                )
            }

            SportIconTopCard(
                sportType = SportType.BOXING,
                badgeCount = boxingCount,
                isSelected = selectedSport == SportType.BOXING,
                showTextLabel = true,
                label = "Boxing",
                onClick = {
                    onSportSelect(if (selectedSport == SportType.BOXING) SportType.ALL else SportType.BOXING)
                }
            )

            SportIconTopCard(
                sportType = SportType.BASKETBALL,
                badgeCount = basketballCount,
                isSelected = selectedSport == SportType.BASKETBALL,
                showTextLabel = true,
                label = "Basketball",
                onClick = {
                    onSportSelect(if (selectedSport == SportType.BASKETBALL) SportType.ALL else SportType.BASKETBALL)
                }
            )

            SportIconTopCard(
                sportType = SportType.RACING,
                badgeCount = racingCount,
                isSelected = selectedSport == SportType.RACING,
                showTextLabel = true,
                label = "Motorsport",
                onClick = {
                    onSportSelect(if (selectedSport == SportType.RACING) SportType.ALL else SportType.RACING)
                }
            )
        }

        // 2. Main Scrollable Area:
        //    - Hero Cover Auto-Carousel Banner right below All/Cricket/Football
        //    - All / Live / Upcoming / Finished Status Filter Row right below Hero Banner
        //    - Match Cards List underneath
        if (isServingStaleCache) {
            Surface(
                color = MirrorGlassBg,
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 2.dp)
                    .border(0.8.dp, MirrorGlassBorder, RoundedCornerShape(10.dp))
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "সর্বশেষ ক্যাশ করা ম্যাচ তালিকা দেখানো হচ্ছে (Showing cached feed)",
                        style = MaterialTheme.typography.labelSmall.copy(color = GoldYellow, fontSize = 9.5.sp),
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(
                        onClick = onManualRefresh,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp),
                        modifier = Modifier.height(24.dp)
                    ) {
                        Text("Retry", color = CyanAccent, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 10.dp),
            contentPadding = PaddingValues(top = 2.dp, bottom = 82.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            // Hero Banner directly below top All/Cricket/Football line (dynamically controlled online via Admin Panel)
            if (showHeroBanner && spotlightLiveMatches.isNotEmpty() && searchQuery.isBlank()) {
                item(key = "featured_live_spotlight_carousel") {
                    HeroCoverAutoCarouselSlider(
                        matches = spotlightLiveMatches,
                        onMatchClick = onMatchClick,
                        onStreamSelectClick = onStreamSelectClick
                    )
                }
            }

            // Status Filter Row (All, Live, Upcoming, Finished) directly BELOW the Hero Banner
            item(key = "status_filter_pills_below_hero") {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(vertical = 3.dp),
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    StatusFilterPill(
                        label = "All",
                        badgeCount = allStatusCount,
                        statusType = null,
                        isSelected = selectedStatus == null,
                        onClick = { onStatusSelect(null) },
                        tag = "filter_all"
                    )
                    StatusFilterPill(
                        label = "Live",
                        badgeCount = liveStatusCount,
                        statusType = MatchStatus.LIVE,
                        isSelected = selectedStatus == MatchStatus.LIVE,
                        onClick = {
                            onStatusSelect(if (selectedStatus == MatchStatus.LIVE) null else MatchStatus.LIVE)
                        },
                        tag = "filter_live"
                    )
                    StatusFilterPill(
                        label = "Upcoming",
                        badgeCount = upcomingStatusCount,
                        statusType = MatchStatus.UPCOMING,
                        isSelected = selectedStatus == MatchStatus.UPCOMING,
                        onClick = {
                            onStatusSelect(if (selectedStatus == MatchStatus.UPCOMING) null else MatchStatus.UPCOMING)
                        },
                        tag = "filter_upcoming"
                    )
                    StatusFilterPill(
                        label = "Finished",
                        badgeCount = finishedStatusCount,
                        statusType = MatchStatus.FINISHED,
                        isSelected = selectedStatus == MatchStatus.FINISHED,
                        onClick = {
                            onStatusSelect(if (selectedStatus == MatchStatus.FINISHED) null else MatchStatus.FINISHED)
                        },
                        tag = "filter_finished"
                    )
                }
            }

            if (filteredMatches.isEmpty()) {
                item(key = "empty_or_loading_matches_box") {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 42.dp, horizontal = 24.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        if (isCrexLoading) {
                            CircularProgressIndicator(
                                color = CyanAccent,
                                strokeWidth = 3.dp,
                                modifier = Modifier.size(34.dp)
                            )
                        } else {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                Text(
                                    text = "No Matches Found",
                                    style = MaterialTheme.typography.titleMedium.copy(
                                        color = TextSecondary,
                                        fontWeight = FontWeight.SemiBold
                                    ),
                                    textAlign = TextAlign.Center
                                )
                                Spacer(modifier = Modifier.height(8.dp))
                                OutlinedButton(
                                    onClick = onManualRefresh,
                                    shape = RoundedCornerShape(12.dp)
                                ) {
                                    Text("Sync Matches Now", color = CyanAccent)
                                }
                            }
                        }
                    }
                }
            } else {
                items(
                    items = filteredMatches,
                    key = { "${it.sport.name}_${it.status}_${it.id}" }
                ) { match ->
                    MatchCard(
                        match = match,
                        onClick = { onMatchClick(match) },
                        onFavoriteToggle = { onFavoriteToggle(match.id) },
                        onStreamSelectClick = { onStreamSelectClick(match) }
                    )
                }
            }
        }
    }
}

@Composable
private fun HeroCoverAutoCarouselSlider(
    matches: List<LiveMatch>,
    onMatchClick: (LiveMatch) -> Unit,
    onStreamSelectClick: (LiveMatch) -> Unit
) {
    val pageCount = matches.size
    if (pageCount == 0) return

    val virtualPageCount = if (pageCount > 1) pageCount * 1000 else 1
    val initialVirtualPage = if (pageCount > 1) pageCount * 200 else 0

    val pagerState = rememberPagerState(
        initialPage = initialVirtualPage,
        pageCount = { virtualPageCount }
    )

    val isDragged by pagerState.interactionSource.collectIsDraggedAsState()

    // Continuous smooth auto-slide one after another every 2.6 seconds (only pauses while user's finger drags)
    LaunchedEffect(pageCount, isDragged) {
        if (pageCount > 1 && !isDragged) {
            while (true) {
                delay(2600L)
                val nextTarget = (pagerState.currentPage + 1) % virtualPageCount
                runCatching {
                    pagerState.animateScrollToPage(
                        page = nextTarget,
                        animationSpec = tween(
                            durationMillis = 650,
                            easing = FastOutSlowInEasing
                        )
                    )
                }
            }
        }
    }

    val activeMatchIndex = pagerState.currentPage % pageCount

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 2.dp)
    ) {
        HorizontalPager(
            state = pagerState,
            contentPadding = PaddingValues(horizontal = 2.dp),
            pageSpacing = 8.dp,
            modifier = Modifier.fillMaxWidth()
        ) { virtualPage ->
            val realIndex = virtualPage % pageCount
            val match = matches[realIndex]
            FeaturedHeroCoverSlide(
                match = match,
                currentIndex = realIndex + 1,
                totalCount = pageCount,
                onClick = { onMatchClick(match) },
                onPlayClick = { onStreamSelectClick(match) }
            )
        }

        if (pageCount > 1) {
            Spacer(modifier = Modifier.height(5.dp))
            // Realistic 3D Glass Page Indicator Pills
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                repeat(pageCount) { index ->
                    val isSelected = activeMatchIndex == index
                    Box(
                        modifier = Modifier
                            .padding(horizontal = 2.5.dp)
                            .height(5.dp)
                            .width(if (isSelected) 20.dp else 5.5.dp)
                            .clip(RoundedCornerShape(99.dp))
                            .background(
                                if (isSelected) {
                                    Brush.horizontalGradient(listOf(LiveGreen, CyanAccent))
                                } else {
                                    Brush.verticalGradient(
                                        listOf(
                                            Color.White.copy(alpha = 0.38f),
                                            Color.White.copy(alpha = 0.14f)
                                        )
                                    )
                                }
                            )
                            .border(
                                width = 0.5.dp,
                                color = if (isSelected) Color.White.copy(alpha = 0.65f) else Color.White.copy(alpha = 0.20f),
                                shape = RoundedCornerShape(99.dp)
                            )
                    )
                }
            }
        }
    }
}

@Composable
private fun FeaturedHeroCoverSlide(
    match: LiveMatch,
    currentIndex: Int,
    totalCount: Int,
    onClick: () -> Unit,
    onPlayClick: () -> Unit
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

    val isLive = match.status == MatchStatus.LIVE
    val team1Display = match.team1Name.ifBlank { team1Visual.countryName }.ifBlank { match.team1Code }
    val team2Display = match.team2Name.ifBlank { team2Visual.countryName }.ifBlank { match.team2Code }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .mirrorGlassCard(cornerRadius = 22.dp, isLive = isLive)
            .clickable(onClick = onClick)
    ) {
        if (match.bannerImageUrl.isNotBlank()) {
            coil.compose.AsyncImage(
                model = match.bannerImageUrl,
                contentDescription = match.tournament,
                contentScale = ContentScale.Crop,
                modifier = Modifier.matchParentSize()
            )
            Box(
                modifier = Modifier
                    .matchParentSize()
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(
                                Color(0xCC060911),
                                Color(0x99060911),
                                Color(0xEB04070E)
                            )
                        )
                    )
            )
        }

        // Stadium Spotlight Cover Backdrop
        Canvas(modifier = Modifier.matchParentSize()) {
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        (if (isLive) LiveRed else CyanAccent).copy(alpha = 0.16f),
                        Color.Transparent
                    ),
                    center = Offset(size.width * 0.20f, size.height * 0.32f),
                    radius = size.minDimension * 0.78f
                ),
                radius = size.minDimension * 0.78f,
                center = Offset(size.width * 0.20f, size.height * 0.32f)
            )
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        SkyBlue.copy(alpha = 0.16f),
                        Color.Transparent
                    ),
                    center = Offset(size.width * 0.82f, size.height * 0.35f),
                    radius = size.minDimension * 0.78f
                ),
                radius = size.minDimension * 0.78f,
                center = Offset(size.width * 0.82f, size.height * 0.35f)
            )
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 10.dp)
        ) {
            // Top Cover Badge Row: LIVE / HOT MATCH + Tournament + Slide Counter
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.weight(1f, fill = false)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .clip(RoundedCornerShape(99.dp))
                            .background(
                                Brush.verticalGradient(
                                    colors = if (isLive) {
                                        listOf(Color(0xFFFF4D6D), LiveRed, Color(0xFF991B1B))
                                    } else {
                                        listOf(GoldYellow.copy(alpha = 0.38f), GoldYellow.copy(alpha = 0.16f))
                                    }
                                )
                            )
                            .border(
                                width = 0.9.dp,
                                brush = Brush.verticalGradient(
                                    colors = listOf(
                                        Color.White.copy(alpha = 0.65f),
                                        if (isLive) LiveRed else GoldYellow
                                    )
                                ),
                                shape = RoundedCornerShape(99.dp)
                            )
                            .padding(horizontal = 7.dp, vertical = 2.dp)
                    ) {
                        Icon(
                            Icons.Default.Sensors,
                            contentDescription = null,
                            tint = if (isLive) Color.White else GoldYellow,
                            modifier = Modifier.size(9.dp)
                        )
                        Spacer(modifier = Modifier.width(3.dp))
                        Text(
                            text = match.heroBadgeText.ifBlank { if (isLive) "LIVE COVER" else "HOT MATCH" },
                            style = MaterialTheme.typography.labelSmall.copy(
                                color = if (isLive) Color.White else GoldYellow,
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 8.sp,
                                letterSpacing = 0.4.sp
                            )
                        )
                    }

                    Text(
                        text = match.tournament,
                        style = MaterialTheme.typography.labelSmall.copy(
                            color = CyanAccent,
                            fontWeight = FontWeight.Bold,
                            fontSize = 9.sp
                        ),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }

                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(99.dp))
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = 0.14f),
                                    Color.White.copy(alpha = 0.04f)
                                )
                            )
                        )
                        .border(
                            0.8.dp,
                            Brush.verticalGradient(
                                colors = listOf(Color.White.copy(alpha = 0.35f), MirrorGlassBorder)
                            ),
                            RoundedCornerShape(99.dp)
                        )
                        .padding(horizontal = 7.dp, vertical = 1.5.dp)
                ) {
                    Text(
                        text = "$currentIndex / $totalCount",
                        style = MaterialTheme.typography.labelSmall.copy(
                            color = Color.White.copy(alpha = 0.85f),
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 8.sp
                        )
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            // Center Hero Face-Off Row (Team 1 vs Team 2)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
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
                        size = 38.dp
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = team1Display,
                        style = MaterialTheme.typography.titleMedium.copy(
                            color = Color.White,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 11.5.sp
                        ),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center
                    )
                }

                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(horizontal = 8.dp)
                ) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(99.dp))
                            .background(
                                Brush.verticalGradient(
                                    colors = listOf(
                                        Color.White.copy(alpha = 0.16f),
                                        Color.White.copy(alpha = 0.04f)
                                    )
                                )
                            )
                            .border(
                                1.dp,
                                Brush.verticalGradient(
                                    colors = listOf(
                                        Color.White.copy(alpha = 0.55f),
                                        if (isLive) LiveRed.copy(alpha = 0.75f) else GoldYellow.copy(alpha = 0.70f)
                                    )
                                ),
                                RoundedCornerShape(99.dp)
                            )
                            .padding(horizontal = 9.dp, vertical = 2.dp)
                    ) {
                        Text(
                            text = "VS",
                            style = MaterialTheme.typography.titleSmall.copy(
                                color = if (isLive) CyanAccent else GoldYellow,
                                fontWeight = FontWeight.ExtraBold,
                                fontSize = 10.sp
                            )
                        )
                    }
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = if (isLive) "LIVE NOW" else match.matchTime.take(14).ifBlank { "Upcoming" },
                        style = MaterialTheme.typography.labelSmall.copy(
                            color = if (isLive) LiveGreen else Color.White.copy(alpha = 0.78f),
                            fontWeight = FontWeight.Bold,
                            fontSize = 8.5.sp
                        ),
                        maxLines = 1
                    )
                }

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
                        size = 38.dp
                    )
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        text = team2Display,
                        style = MaterialTheme.typography.titleMedium.copy(
                            color = Color.White,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 11.5.sp
                        ),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center
                    )
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            // Bottom OTT Cover Action Dock with Realistic 3D Jewel Play Button
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(15.dp))
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(
                                Color.White.copy(alpha = 0.11f),
                                Color(0xFF060B14).copy(alpha = 0.76f)
                            )
                        )
                    )
                    .border(
                        width = 0.9.dp,
                        brush = Brush.verticalGradient(
                            colors = listOf(
                                Color.White.copy(alpha = 0.34f),
                                CyanAccent.copy(alpha = 0.22f)
                            )
                        ),
                        shape = RoundedCornerShape(15.dp)
                    )
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "$team1Display vs $team2Display",
                        style = MaterialTheme.typography.bodyMedium.copy(
                            color = Color.White,
                            fontWeight = FontWeight.ExtraBold,
                            fontSize = 11.sp
                        ),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Spacer(modifier = Modifier.height(1.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = Icons.Default.LiveTv,
                            contentDescription = null,
                            tint = CyanAccent,
                            modifier = Modifier.size(11.dp)
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = "${match.sport.displayName}  |  ${if (isLive) "LIVE FHD" else "HD Stream"}  |  Instant Play",
                            style = MaterialTheme.typography.labelSmall.copy(
                                color = Color.White.copy(alpha = 0.76f),
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 8.5.sp
                            ),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }

                Spacer(modifier = Modifier.width(8.dp))

                // Realistic 3D Glossy Jewel Play Button (convex dome + top specular glare + outer neon bezel)
                Box(
                    modifier = Modifier
                        .size(35.dp)
                        .clip(CircleShape)
                        .background(
                            Brush.radialGradient(
                                colors = listOf(
                                    Color(0xFF6EE7B7),
                                    LiveGreen,
                                    CyanAccent,
                                    Color(0xFF0284C7)
                                ),
                                center = Offset(22f, 20f),
                                radius = 65f
                            )
                        )
                        .border(
                            width = 1.3.dp,
                            brush = Brush.verticalGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = 0.90f),
                                    CyanAccent,
                                    Color(0xFF047857)
                                )
                            ),
                            shape = CircleShape
                        )
                        .clickable(onClick = onPlayClick),
                    contentAlignment = Alignment.Center
                ) {
                    // Top curved glass reflection on Play button
                    Canvas(modifier = Modifier.fillMaxSize()) {
                        drawArc(
                            brush = Brush.verticalGradient(
                                colors = listOf(
                                    Color.White.copy(alpha = 0.60f),
                                    Color.Transparent
                                )
                            ),
                            startAngle = 190f,
                            sweepAngle = 160f,
                            useCenter = false,
                            topLeft = Offset(size.width * 0.14f, size.height * 0.08f),
                            size = Size(size.width * 0.72f, size.height * 0.45f),
                            style = Stroke(width = 2.2.dp.toPx(), cap = StrokeCap.Round)
                        )
                    }
                    Icon(
                        imageVector = Icons.Default.PlayArrow,
                        contentDescription = "Play Live Stream",
                        tint = Color(0xFF021019),
                        modifier = Modifier.size(19.dp)
                    )
                }
            }
        }
    }
}

@Composable
private fun Realistic3DCapsuleSurface(
    isSelected: Boolean,
    accentColor: Color,
    onClick: () -> Unit,
    testTag: String,
    content: @Composable RowScope.() -> Unit
) {
    val shape = RoundedCornerShape(99.dp)
    Box(
        modifier = Modifier
            .height(32.dp)
            .animateContentSize()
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
                            CyanAccent.copy(alpha = 0.18f)
                        )
                    }
                ),
                shape = shape
            )
            .clickable(onClick = onClick)
            .testTag(testTag),
        contentAlignment = Alignment.Center
    ) {
        // 3D Convex Glass Specular Top Gloss + Active Bottom Neon Filament
        Canvas(modifier = Modifier.matchParentSize()) {
            // Top curved glass reflection sheen
            drawRoundRect(
                brush = Brush.verticalGradient(
                    colors = listOf(
                        Color.White.copy(alpha = if (isSelected) 0.26f else 0.14f),
                        Color.Transparent
                    )
                ),
                topLeft = Offset(size.width * 0.06f, 1.dp.toPx()),
                size = Size(size.width * 0.88f, size.height * 0.44f),
                cornerRadius = CornerRadius(size.height, size.height)
            )
            // Bottom LED glow bar when selected
            if (isSelected) {
                drawLine(
                    brush = Brush.horizontalGradient(
                        colors = listOf(
                            Color.Transparent,
                            accentColor,
                            Color.White,
                            accentColor,
                            Color.Transparent
                        )
                    ),
                    start = Offset(size.width * 0.20f, size.height - 1.2.dp.toPx()),
                    end = Offset(size.width * 0.80f, size.height - 1.2.dp.toPx()),
                    strokeWidth = 2.dp.toPx(),
                    cap = StrokeCap.Round
                )
            }
        }

        Row(
            modifier = Modifier.padding(start = 5.dp, end = 7.dp, top = 2.dp, bottom = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.5.dp),
            content = content
        )
    }
}

@Composable
private fun Realistic3DIconSphere(
    accentColor: Color,
    isSelected: Boolean,
    content: @Composable BoxScope.() -> Unit
) {
    Box(
        modifier = Modifier
            .size(22.dp)
            .clip(CircleShape)
            .background(
                Brush.radialGradient(
                    colors = if (isSelected) {
                        listOf(
                            Color.White.copy(alpha = 0.45f),
                            accentColor.copy(alpha = 0.42f),
                            Color(0xFF040914).copy(alpha = 0.92f)
                        )
                    } else {
                        listOf(
                            Color.White.copy(alpha = 0.24f),
                            Color(0xFF162235).copy(alpha = 0.75f),
                            Color(0xFF050811).copy(alpha = 0.95f)
                        )
                    }
                )
            )
            .border(
                width = 0.9.dp,
                brush = Brush.verticalGradient(
                    colors = listOf(
                        Color.White.copy(alpha = if (isSelected) 0.85f else 0.45f),
                        if (isSelected) accentColor else Color.White.copy(alpha = 0.15f)
                    )
                ),
                shape = CircleShape
            ),
        contentAlignment = Alignment.Center
    ) {
        content()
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
}

@Composable
private fun Realistic3DCounterBadge(
    count: Int,
    accentColor: Color,
    isSelected: Boolean,
    forceWhiteSelectedText: Boolean = false
) {
    Box(
        modifier = Modifier
            .clip(RoundedCornerShape(99.dp))
            .background(
                Brush.verticalGradient(
                    colors = if (isSelected) {
                        listOf(
                            Color.White.copy(alpha = 0.35f),
                            accentColor,
                            accentColor.copy(alpha = 0.85f)
                        )
                    } else {
                        listOf(
                            accentColor.copy(alpha = 0.34f),
                            Color(0xFF09101D).copy(alpha = 0.90f)
                        )
                    }
                )
            )
            .border(
                width = 0.8.dp,
                brush = Brush.verticalGradient(
                    colors = listOf(
                        Color.White.copy(alpha = if (isSelected) 0.80f else 0.38f),
                        accentColor.copy(alpha = 0.65f)
                    )
                ),
                shape = RoundedCornerShape(99.dp)
            )
            .padding(horizontal = 5.5.dp, vertical = 1.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            text = count.toString(),
            style = MaterialTheme.typography.labelSmall.copy(
                color = if (isSelected) {
                    if (forceWhiteSelectedText) Color.White else Color(0xFF030B14)
                } else {
                    Color.White
                },
                fontWeight = FontWeight.ExtraBold,
                fontSize = 8.5.sp
            )
        )
    }
}

@Composable
internal fun SportIconTopCard(
    sportType: SportType,
    badgeCount: Int,
    isSelected: Boolean,
    showTextLabel: Boolean,
    label: String,
    onClick: () -> Unit
) {
    val sportEmoji = when (sportType) {
        SportType.ALL -> "🔥"
        SportType.CRICKET -> "🏏"
        SportType.FOOTBALL -> "⚽"
        SportType.TENNIS -> "🎾"
        SportType.BOXING -> "🥊"
        SportType.BASKETBALL -> "🏀"
        SportType.RACING -> "🏎️"
        else -> "⚡"
    }

    val accentColor = when (sportType) {
        SportType.CRICKET -> LiveGreen
        SportType.FOOTBALL -> CyanAccent
        SportType.ALL -> GoldYellow
        else -> CyanAccent
    }

    Realistic3DCapsuleSurface(
        isSelected = isSelected,
        accentColor = accentColor,
        onClick = onClick,
        testTag = "sport_chip_${label.lowercase()}"
    ) {
        Realistic3DIconSphere(
            accentColor = accentColor,
            isSelected = isSelected
        ) {
            Text(text = sportEmoji, fontSize = 10.5.sp)
        }
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium.copy(
                color = if (isSelected) Color.White else Color.White.copy(alpha = 0.92f),
                fontWeight = FontWeight.ExtraBold,
                fontSize = 10.5.sp
            ),
            maxLines = 1
        )
        Realistic3DCounterBadge(
            count = badgeCount,
            accentColor = if (isSelected) accentColor else LiveRed,
            isSelected = isSelected,
            forceWhiteSelectedText = false
        )
    }
}

@Composable
internal fun StatusFilterPill(
    label: String,
    badgeCount: Int? = null,
    statusType: MatchStatus? = null,
    isSelected: Boolean,
    onClick: () -> Unit,
    tag: String
) {
    val cleanLabel = remember(label) {
        label.substringBefore("(").trim()
    }
    val resolvedCount = remember(label, badgeCount) {
        badgeCount ?: label.substringAfter("(", "").substringBefore(")", "").trim().toIntOrNull() ?: 0
    }
    val resolvedStatus = remember(cleanLabel, statusType) {
        statusType ?: when {
            cleanLabel.equals("Live", ignoreCase = true) -> MatchStatus.LIVE
            cleanLabel.equals("Upcoming", ignoreCase = true) -> MatchStatus.UPCOMING
            cleanLabel.equals("Finished", ignoreCase = true) -> MatchStatus.FINISHED
            else -> null
        }
    }

    val accentColor = when (resolvedStatus) {
        MatchStatus.LIVE -> LiveRed
        MatchStatus.UPCOMING -> GoldYellow
        MatchStatus.FINISHED -> LiveGreen
        else -> CyanAccent
    }

    Realistic3DCapsuleSurface(
        isSelected = isSelected,
        accentColor = accentColor,
        onClick = onClick,
        testTag = tag
    ) {
        Realistic3DIconSphere(
            accentColor = accentColor,
            isSelected = isSelected
        ) {
            Canvas(modifier = Modifier.size(13.dp)) {
                val c = Offset(size.width / 2f, size.height / 2f)
                val r = size.minDimension / 2f
                when (resolvedStatus) {
                    MatchStatus.LIVE -> {
                        // Realistic 3D Broadcast LED Beacon + Signal Ring
                        drawCircle(
                            color = LiveRed.copy(alpha = 0.45f),
                            radius = r * 0.95f,
                            center = c,
                            style = Stroke(width = 1.2.dp.toPx())
                        )
                        drawCircle(
                            brush = Brush.radialGradient(
                                colors = listOf(Color(0xFFFFB3C1), LiveRed, Color(0xFF880E25)),
                                center = Offset(c.x - r * 0.2f, c.y - r * 0.2f),
                                radius = r * 0.8f
                            ),
                            radius = r * 0.56f,
                            center = c
                        )
                    }
                    MatchStatus.UPCOMING -> {
                        // Realistic 3D Chronometer Dial
                        drawCircle(
                            color = GoldYellow,
                            radius = r * 0.85f,
                            center = c,
                            style = Stroke(width = 1.3.dp.toPx())
                        )
                        drawLine(
                            color = Color.White,
                            start = c,
                            end = Offset(c.x, c.y - r * 0.52f),
                            strokeWidth = 1.3.dp.toPx(),
                            cap = StrokeCap.Round
                        )
                        drawLine(
                            color = GoldYellow,
                            start = c,
                            end = Offset(c.x + r * 0.44f, c.y + r * 0.18f),
                            strokeWidth = 1.3.dp.toPx(),
                            cap = StrokeCap.Round
                        )
                    }
                    MatchStatus.FINISHED -> {
                        // Realistic 3D Verified Emblem Checkmark
                        drawCircle(
                            color = LiveGreen.copy(alpha = 0.35f),
                            radius = r * 0.88f,
                            center = c
                        )
                        val checkPath = Path().apply {
                            moveTo(size.width * 0.24f, size.height * 0.52f)
                            lineTo(size.width * 0.44f, size.height * 0.72f)
                            lineTo(size.width * 0.78f, size.height * 0.30f)
                        }
                        drawPath(
                            path = checkPath,
                            color = Color.White,
                            style = Stroke(
                                width = 1.7.dp.toPx(),
                                cap = StrokeCap.Round,
                                join = StrokeJoin.Round
                            )
                        )
                    }
                    else -> {
                        // Realistic 3D Starburst / All-Grid Beacon
                        drawCircle(
                            color = CyanAccent,
                            radius = r * 0.82f,
                            center = c,
                            style = Stroke(width = 1.2.dp.toPx())
                        )
                        drawCircle(
                            color = Color.White,
                            radius = r * 0.32f,
                            center = c
                        )
                    }
                }
            }
        }
        Text(
            text = cleanLabel,
            style = MaterialTheme.typography.bodyMedium.copy(
                fontWeight = FontWeight.ExtraBold,
                color = if (isSelected) Color.White else Color.White.copy(alpha = 0.92f),
                fontSize = 10.5.sp
            ),
            maxLines = 1
        )
        Realistic3DCounterBadge(
            count = resolvedCount,
            accentColor = accentColor,
            isSelected = isSelected,
            forceWhiteSelectedText = resolvedStatus == MatchStatus.LIVE
        )
    }
}

