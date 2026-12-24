package com.nothomealone.location.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.location.LocationMemberRoute
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.ui.whereaboutsText
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.TodaySection
import com.nothomealone.modules.TodaySectionContent
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_today_family
import com.nothomealone.resources.location_today_open_map
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.Face
import com.nothomealone.ui.components.FaceRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Instant

/** Location on Today: "Family", with a face for each member who shares with the caller or paused, and the way to the map. */
object LocationTodaySection : TodaySection {
    override val order: Int = 3

    @Composable
    override fun content(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
    ): TodaySectionContent = locationTodayContent(navigator, koinViewModel())
}

@Composable
internal fun locationTodayContent(
    navigator: ShellNavigator,
    viewModel: LocationTodayViewModel,
): TodaySectionContent {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val members = uiState.shown
    val now = uiState.now
    return TodaySectionContent(
        state = uiState.sectionState,
        onRetry = viewModel::refresh,
        rows =
            if (members.isNotEmpty()) {
                {
                    FamilyFaces(
                        members = members,
                        now = now,
                        onOpenMap = { navigator.openModule(ModuleKeys.LOCATION) },
                        onOpenMember = { navigator.push(LocationMemberRoute(it)) },
                    )
                }
            } else {
                null
            },
    )
}

/** The title with "Open map", and the faces, each opening the person on the map. */
@Composable
private fun FamilyFaces(
    members: List<MemberOnMap>,
    now: Instant,
    onOpenMap: () -> Unit,
    onOpenMember: (memberId: String) -> Unit,
) {
    val timeZone = TimeZone.currentSystemDefault()
    SectionTitle(
        title = stringResource(Res.string.location_today_family),
        action = stringResource(Res.string.location_today_open_map),
        onAction = onOpenMap,
        opensScreen = true,
    )
    FaceRow(
        faces =
            members.map { onMap ->
                Face(
                    name = greetingName(onMap.member.displayName),
                    color = memberColor(onMap.member.colour),
                    status = whereaboutsText(onMap, now, timeZone),
                    photoUrl = onMap.member.avatarUrl,
                    onClick = { onOpenMember(onMap.member.id) },
                )
            },
    )
}
