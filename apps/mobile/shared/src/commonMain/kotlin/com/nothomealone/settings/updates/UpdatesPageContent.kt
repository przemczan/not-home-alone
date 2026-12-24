package com.nothomealone.settings.updates

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_settings_updates_betas_label
import com.nothomealone.resources.common_settings_updates_check_off
import com.nothomealone.resources.common_settings_updates_checks_off
import com.nothomealone.resources.common_settings_updates_container_title
import com.nothomealone.resources.common_settings_updates_dev_build_notice
import com.nothomealone.resources.common_settings_updates_git_new_commit
import com.nothomealone.resources.common_settings_updates_git_no_commit
import com.nothomealone.resources.common_settings_updates_git_up_to_date
import com.nothomealone.resources.common_settings_updates_interrupted_body
import com.nothomealone.resources.common_settings_updates_mobile_all_notes
import com.nothomealone.resources.common_settings_updates_mobile_backed_up_first
import com.nothomealone.resources.common_settings_updates_mobile_betas_hint
import com.nothomealone.resources.common_settings_updates_mobile_by_hand
import com.nothomealone.resources.common_settings_updates_mobile_is_back
import com.nothomealone.resources.common_settings_updates_mobile_is_coming_back
import com.nothomealone.resources.common_settings_updates_mobile_is_installed
import com.nothomealone.resources.common_settings_updates_mobile_is_installing
import com.nothomealone.resources.common_settings_updates_mobile_is_latest
import com.nothomealone.resources.common_settings_updates_mobile_is_new_commit
import com.nothomealone.resources.common_settings_updates_mobile_is_out
import com.nothomealone.resources.common_settings_updates_mobile_is_running
import com.nothomealone.resources.common_settings_updates_mobile_lost
import com.nothomealone.resources.common_settings_updates_mobile_not_finished
import com.nothomealone.resources.common_settings_updates_mobile_on_server
import com.nothomealone.resources.common_settings_updates_mobile_put_back
import com.nothomealone.resources.common_settings_updates_mobile_restarting
import com.nothomealone.resources.common_settings_updates_mobile_still_runs
import com.nothomealone.resources.common_settings_updates_mobile_stops_for_minute
import com.nothomealone.resources.common_settings_updates_mobile_switch_on
import com.nothomealone.resources.common_settings_updates_mobile_switched_off
import com.nothomealone.resources.common_settings_updates_mobile_took_minutes
import com.nothomealone.resources.common_settings_updates_mobile_updates
import com.nothomealone.resources.common_settings_updates_mobile_whats_new
import com.nothomealone.resources.common_settings_updates_no_release
import com.nothomealone.resources.common_settings_updates_older_latest
import com.nothomealone.resources.common_settings_updates_older_latest_beta
import com.nothomealone.resources.common_settings_updates_reason_rollback_failed
import com.nothomealone.resources.common_settings_updates_result_failed
import com.nothomealone.resources.common_settings_updates_run_rolling_back
import com.nothomealone.resources.common_settings_updates_unsupported
import com.nothomealone.resources.ic_flask_conical
import com.nothomealone.resources.ic_power
import com.nothomealone.resources.ic_server
import com.nothomealone.settings.PhoneClock
import com.nothomealone.ui.components.BigNumber
import com.nothomealone.ui.components.CommandBox
import com.nothomealone.ui.components.Copying
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.ScreenHint
import com.nothomealone.ui.components.ScreenText
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SettingRow
import com.nothomealone.ui.components.SettingSwitchRow
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import kotlin.math.roundToInt

/** The [page] behind the dock, what is wrong first. */
@Composable
internal fun UpdatesPageContent(
    uiState: UpdatesUiState,
    overview: UpdatesOverview,
    page: UpdatesPage,
    recovering: Copying,
    actions: UpdatesActions,
    clock: PhoneClock,
    padding: PaddingValues,
    onOpen: (OpenedUpdates) -> Unit,
) {
    val scroll = rememberScrollState()
    val errors = listOfNotNull(uiState.checkError, uiState.installError, uiState.switchError, uiState.betasError)
    // Why a tap in the dock did nothing is said at the top.
    LaunchedEffect(errors) { if (errors.isNotEmpty()) scroll.animateScrollTo(0) }
    Column(modifier = Modifier.fillMaxSize().verticalScroll(scroll).padding(padding)) {
        when (page) {
            is UpdatesPage.Working -> {
                WorkingPage(page, overview)
            }

            is UpdatesPage.Ended -> {
                UpdateWarnings(uiState, overview, clock, actions.onOpenLink)
                EndedPage(page.run, overview, onOpen)
            }

            is UpdatesPage.Recovery -> {
                RecoveryPage(page.run, recovering)
            }

            is UpdatesPage.NotFollowed -> {
                EmptyMessage(
                    icon = Res.drawable.ic_server,
                    title = stringResource(notFollowedTitle(page)),
                    // The server answered, so what went wrong is never that it can't be reached.
                    text =
                        stringResource(
                            if (page.cause == null) Res.string.common_settings_updates_mobile_lost else Res.string.common_errors_generic,
                        ),
                )
            }

            is UpdatesPage.Resting -> {
                UpdateWarnings(uiState, overview, clock, actions.onOpenLink)
                RestingPage(page, uiState, overview, actions, clock, onOpen)
            }
        }
    }
}

@Composable
private fun WorkingPage(
    page: UpdatesPage.Working,
    overview: UpdatesOverview,
) {
    val rollingBack = page.step == UpdateRunStep.RollingBack
    if (rollingBack) {
        BigNumber(page.run.fromVersion, stringResource(Res.string.common_settings_updates_mobile_is_coming_back))
    } else {
        BigNumber(page.run.toVersion, stringResource(Res.string.common_settings_updates_mobile_is_installing))
    }
    ScreenHint(
        stringResource(
            when (page.step) {
                UpdateRunStep.RollingBack -> Res.string.common_settings_updates_run_rolling_back
                UpdateRunStep.Restarting -> Res.string.common_settings_updates_mobile_restarting
                else -> Res.string.common_settings_updates_mobile_stops_for_minute
            },
        ),
    )
    RunSteps(stepsAt(page.step, git = overview.gitSource != null), page.run)
}

@Composable
private fun EndedPage(
    run: UpdateRun,
    overview: UpdatesOverview,
    onOpen: (OpenedUpdates) -> Unit,
) {
    if (run.state == UpdateRunState.Succeeded) {
        BigNumber(run.toVersion, stringResource(Res.string.common_settings_updates_mobile_is_installed))
        run.finishedAt?.let { finishedAt ->
            val minutes = ((finishedAt - run.startedAt).inWholeSeconds / SECONDS_PER_MINUTE).roundToInt().coerceAtLeast(1)
            ScreenHint(pluralStringResource(Res.plurals.common_settings_updates_mobile_took_minutes, minutes, minutes))
        }
        overview.latest?.takeIf { it.version == run.toVersion }?.let { WhatsNew(it, onOpen) }
        return
    }
    if (run.state == UpdateRunState.RolledBack) {
        BigNumber(run.fromVersion, stringResource(Res.string.common_settings_updates_mobile_is_back))
        ScreenHint(stringResource(Res.string.common_settings_updates_mobile_put_back, run.toVersion, run.fromVersion))
    } else {
        BigNumber(run.fromVersion, stringResource(Res.string.common_settings_updates_mobile_still_runs))
        ScreenHint(stringResource(Res.string.common_settings_updates_result_failed, run.toVersion))
    }
    RunSteps(stepsOf(run, git = overview.gitSource != null), run)
}

@Composable
private fun RecoveryPage(
    run: UpdateRun,
    recovering: Copying,
) {
    BigNumber(run.toVersion, stringResource(Res.string.common_settings_updates_mobile_not_finished))
    ScreenText(
        stringResource(
            if (run.reason == UpdateRunReason.RollbackFailed) {
                Res.string.common_settings_updates_reason_rollback_failed
            } else {
                Res.string.common_settings_updates_interrupted_body
            },
        ),
    )
    CommandBox(UPDATE_RECOVER, recovering)
}

@Composable
private fun RestingPage(
    page: UpdatesPage.Resting,
    uiState: UpdatesUiState,
    overview: UpdatesOverview,
    actions: UpdatesActions,
    clock: PhoneClock,
    onOpen: (OpenedUpdates) -> Unit,
) {
    val git = overview.gitSource
    val latest = overview.latest
    val newer = page.offer == UpdateOffer.Newer
    if (newer) {
        val commit = git?.latestCommit
        if (commit != null) {
            BigNumber(shortCommit(commit), stringResource(Res.string.common_settings_updates_mobile_is_new_commit))
        } else {
            BigNumber(latest?.version.orEmpty(), stringResource(Res.string.common_settings_updates_mobile_is_out))
        }
    } else {
        val unit =
            if (page.offer == UpdateOffer.UpToDate) {
                Res.string.common_settings_updates_mobile_is_latest
            } else {
                Res.string.common_settings_updates_mobile_is_running
            }
        BigNumber(overview.running.version, stringResource(unit))
    }
    hints(page, overview).forEach { ScreenHint(it) }
    if (newer && latest != null) WhatsNew(latest, onOpen)
    if (page.way == UpdateWay.SwitchedOff || (page.way == UpdateWay.PullImage && !newer)) {
        OnTheServer(page.way, overview, onOpen)
    }
    if (git != null) {
        GitSection(git, overview, uiState, actions, clock, onOpen)
    } else if (!newer) {
        SectionTitle(stringResource(Res.string.common_settings_updates_mobile_updates))
        uiState.includeBetas?.takeIf { overview.check.enabled }?.let { on ->
            SettingSwitchRow(
                text = stringResource(Res.string.common_settings_updates_betas_label),
                icon = Res.drawable.ic_flask_conical,
                checked = on,
                onCheckedChange = actions.onIncludeBetas,
                supporting = stringResource(Res.string.common_settings_updates_mobile_betas_hint),
                enabled = !uiState.offline,
            )
        }
        updateDetails(overview, clock, actions.onOpenLink, onOpen).forEach { DetailSetting(it) }
    }
}

/** What to know about the version in large. */
@Composable
private fun hints(
    page: UpdatesPage.Resting,
    overview: UpdatesOverview,
): List<String> {
    val git = overview.gitSource
    val running = overview.running.version
    val about =
        when (page.offer) {
            UpdateOffer.Newer -> {
                when {
                    page.way == UpdateWay.PullImage -> stringResource(Res.string.common_settings_updates_container_title)
                    page.way != UpdateWay.Settings -> null
                    git != null -> stringResource(Res.string.common_settings_updates_git_new_commit, git.latestVersion.orEmpty())
                    else -> stringResource(Res.string.common_settings_updates_mobile_backed_up_first)
                }
            }

            UpdateOffer.UpToDate -> {
                git?.let { stringResource(Res.string.common_settings_updates_git_up_to_date) }
            }

            UpdateOffer.OlderLatest -> {
                val beta = running.contains('-')
                stringResource(
                    if (beta) Res.string.common_settings_updates_older_latest_beta else Res.string.common_settings_updates_older_latest,
                    running,
                    overview.latest?.version.orEmpty(),
                )
            }

            UpdateOffer.DevelopmentBuild -> {
                stringResource(Res.string.common_settings_updates_dev_build_notice)
            }

            UpdateOffer.NoneFound -> {
                stringResource(
                    if (git != null) Res.string.common_settings_updates_git_no_commit else Res.string.common_settings_updates_no_release,
                ).takeIf { overview.check.enabled }
            }
        }
    // A development build is offered no releases, so how they would install doesn't matter to it.
    val way =
        when (page.way.takeIf { page.offer != UpdateOffer.DevelopmentBuild }) {
            UpdateWay.ChecksOff -> Res.string.common_settings_updates_checks_off
            UpdateWay.Unsupported -> Res.string.common_settings_updates_unsupported
            else -> null
        }
    val checksOff = Res.string.common_settings_updates_check_off.takeUnless { overview.check.enabled }
    return listOfNotNull(about, way?.let { stringResource(it) }, checksOff?.let { stringResource(it) })
}

/** The first lines of the release notes, plain text from GitHub; all of them open from the dock. */
@Composable
private fun WhatsNew(
    release: Release,
    onOpen: (OpenedUpdates) -> Unit,
) {
    val lines = release.notes.lineSequence().filter { it.isNotBlank() }
    if (lines.none()) return
    SectionTitle(
        title = stringResource(Res.string.common_settings_updates_mobile_whats_new),
        action = stringResource(Res.string.common_settings_updates_mobile_all_notes),
        onAction = { onOpen(OpenedUpdates.Notes) },
    )
    ScreenText(lines.take(NOTES_LINES).joinToString("\n"))
}

/** The commands that update a server this screen can't, or let it. */
@Composable
private fun OnTheServer(
    way: UpdateWay,
    overview: UpdatesOverview,
    onOpen: (OpenedUpdates) -> Unit,
) {
    SectionTitle(stringResource(Res.string.common_settings_updates_mobile_on_server))
    if (way == UpdateWay.PullImage) {
        SettingRow(
            text = stringResource(Res.string.common_settings_updates_container_title),
            icon = Res.drawable.ic_server,
            onClick = { onOpen(OpenedUpdates.PullImage) },
        )
        return
    }
    SettingRow(
        text = stringResource(Res.string.common_settings_updates_mobile_switch_on),
        icon = Res.drawable.ic_power,
        supporting = stringResource(Res.string.common_settings_updates_mobile_switched_off),
        onClick = { onOpen(OpenedUpdates.SwitchOn) },
    )
    // The one-liner would install a release over a test instance.
    if (overview.gitSource == null && overview.repository != null) {
        SettingRow(
            text = stringResource(Res.string.common_settings_updates_mobile_by_hand),
            icon = Res.drawable.ic_server,
            onClick = { onOpen(OpenedUpdates.ByHand) },
        )
    }
}

private const val SECONDS_PER_MINUTE = 60.0
private const val NOTES_LINES = 5
