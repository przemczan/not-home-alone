package com.nothomealone.settings.updates

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.KeepScreenOn
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.common_settings_sections_updates
import com.nothomealone.resources.common_settings_updates_check_button
import com.nothomealone.resources.common_settings_updates_check_failure_bad_answer
import com.nothomealone.resources.common_settings_updates_check_failure_network
import com.nothomealone.resources.common_settings_updates_check_failure_rate_limited
import com.nothomealone.resources.common_settings_updates_check_off
import com.nothomealone.resources.common_settings_updates_check_rate_limited
import com.nothomealone.resources.common_settings_updates_check_rate_limited_soon
import com.nothomealone.resources.common_settings_updates_check_running
import com.nothomealone.resources.common_settings_updates_checks_off
import com.nothomealone.resources.common_settings_updates_container_body
import com.nothomealone.resources.common_settings_updates_container_new_major
import com.nothomealone.resources.common_settings_updates_container_title
import com.nothomealone.resources.common_settings_updates_copied
import com.nothomealone.resources.common_settings_updates_copy_command
import com.nothomealone.resources.common_settings_updates_copy_failed
import com.nothomealone.resources.common_settings_updates_dev_build_badge
import com.nothomealone.resources.common_settings_updates_dev_build_notice
import com.nothomealone.resources.common_settings_updates_git_build_warning
import com.nothomealone.resources.common_settings_updates_git_button
import com.nothomealone.resources.common_settings_updates_git_check_failed
import com.nothomealone.resources.common_settings_updates_git_latest_commit
import com.nothomealone.resources.common_settings_updates_git_new_commit
import com.nothomealone.resources.common_settings_updates_git_no_commit
import com.nothomealone.resources.common_settings_updates_git_returned_to_main
import com.nothomealone.resources.common_settings_updates_git_setup_link
import com.nothomealone.resources.common_settings_updates_git_source
import com.nothomealone.resources.common_settings_updates_git_switch_button
import com.nothomealone.resources.common_settings_updates_git_switch_failed
import com.nothomealone.resources.common_settings_updates_git_switch_failed_because
import com.nothomealone.resources.common_settings_updates_git_switch_in_progress
import com.nothomealone.resources.common_settings_updates_git_switch_label
import com.nothomealone.resources.common_settings_updates_git_switch_main_migrations_missing
import com.nothomealone.resources.common_settings_updates_git_switch_migrations_missing
import com.nothomealone.resources.common_settings_updates_git_switch_placeholder
import com.nothomealone.resources.common_settings_updates_git_switch_running
import com.nothomealone.resources.common_settings_updates_git_switch_to_main
import com.nothomealone.resources.common_settings_updates_git_switch_unavailable
import com.nothomealone.resources.common_settings_updates_git_up_to_date
import com.nothomealone.resources.common_settings_updates_install_button
import com.nothomealone.resources.common_settings_updates_install_in_progress
import com.nothomealone.resources.common_settings_updates_install_newer
import com.nothomealone.resources.common_settings_updates_install_not_latest
import com.nothomealone.resources.common_settings_updates_install_not_latest_commit
import com.nothomealone.resources.common_settings_updates_install_not_newer
import com.nothomealone.resources.common_settings_updates_install_same_commit
import com.nothomealone.resources.common_settings_updates_install_starting
import com.nothomealone.resources.common_settings_updates_install_unavailable
import com.nothomealone.resources.common_settings_updates_interrupted_body
import com.nothomealone.resources.common_settings_updates_interrupted_title
import com.nothomealone.resources.common_settings_updates_intro
import com.nothomealone.resources.common_settings_updates_load_failed
import com.nothomealone.resources.common_settings_updates_mobile_done
import com.nothomealone.resources.common_settings_updates_mobile_lost
import com.nothomealone.resources.common_settings_updates_mobile_succeeded
import com.nothomealone.resources.common_settings_updates_no_release
import com.nothomealone.resources.common_settings_updates_older_latest
import com.nothomealone.resources.common_settings_updates_older_latest_beta
import com.nothomealone.resources.common_settings_updates_reason_backup_failed
import com.nothomealone.resources.common_settings_updates_reason_bad_request
import com.nothomealone.resources.common_settings_updates_reason_bad_signature
import com.nothomealone.resources.common_settings_updates_reason_build_failed
import com.nothomealone.resources.common_settings_updates_reason_busy
import com.nothomealone.resources.common_settings_updates_reason_checksum_mismatch
import com.nothomealone.resources.common_settings_updates_reason_download_missing
import com.nothomealone.resources.common_settings_updates_reason_install_failed
import com.nothomealone.resources.common_settings_updates_reason_interrupted
import com.nothomealone.resources.common_settings_updates_reason_migrations_missing
import com.nothomealone.resources.common_settings_updates_reason_no_pinned_keys
import com.nothomealone.resources.common_settings_updates_reason_no_space
import com.nothomealone.resources.common_settings_updates_reason_not_newer
import com.nothomealone.resources.common_settings_updates_reason_rollback_failed
import com.nothomealone.resources.common_settings_updates_reason_rollback_unsafe
import com.nothomealone.resources.common_settings_updates_reason_same_commit
import com.nothomealone.resources.common_settings_updates_reason_start_failed
import com.nothomealone.resources.common_settings_updates_reason_switched_off
import com.nothomealone.resources.common_settings_updates_reason_too_large
import com.nothomealone.resources.common_settings_updates_reason_unhealthy
import com.nothomealone.resources.common_settings_updates_reason_unknown
import com.nothomealone.resources.common_settings_updates_reason_unsafe_archive
import com.nothomealone.resources.common_settings_updates_reason_wrong_architecture
import com.nothomealone.resources.common_settings_updates_release_branch
import com.nothomealone.resources.common_settings_updates_release_commit
import com.nothomealone.resources.common_settings_updates_release_last_check
import com.nothomealone.resources.common_settings_updates_release_last_failure
import com.nothomealone.resources.common_settings_updates_release_last_update
import com.nothomealone.resources.common_settings_updates_release_latest
import com.nothomealone.resources.common_settings_updates_release_never
import com.nothomealone.resources.common_settings_updates_release_no_update_yet
import com.nothomealone.resources.common_settings_updates_release_none_found
import com.nothomealone.resources.common_settings_updates_release_notes
import com.nothomealone.resources.common_settings_updates_release_notes_link
import com.nothomealone.resources.common_settings_updates_release_run_versions
import com.nothomealone.resources.common_settings_updates_release_running
import com.nothomealone.resources.common_settings_updates_release_title
import com.nothomealone.resources.common_settings_updates_result_failed
import com.nothomealone.resources.common_settings_updates_result_rolled_back
import com.nothomealone.resources.common_settings_updates_run_installing
import com.nothomealone.resources.common_settings_updates_run_restarting
import com.nothomealone.resources.common_settings_updates_run_rolling_back
import com.nothomealone.resources.common_settings_updates_run_step_of
import com.nothomealone.resources.common_settings_updates_state_failed
import com.nothomealone.resources.common_settings_updates_state_interrupted
import com.nothomealone.resources.common_settings_updates_state_rolled_back
import com.nothomealone.resources.common_settings_updates_state_running
import com.nothomealone.resources.common_settings_updates_state_succeeded
import com.nothomealone.resources.common_settings_updates_step_backing_up
import com.nothomealone.resources.common_settings_updates_step_building
import com.nothomealone.resources.common_settings_updates_step_checking
import com.nothomealone.resources.common_settings_updates_step_downloading
import com.nothomealone.resources.common_settings_updates_step_installing
import com.nothomealone.resources.common_settings_updates_step_restarting
import com.nothomealone.resources.common_settings_updates_step_rolling_back
import com.nothomealone.resources.common_settings_updates_switched_off_body
import com.nothomealone.resources.common_settings_updates_unsupported
import com.nothomealone.resources.common_settings_updates_up_to_date
import com.nothomealone.resources.common_settings_updates_update_title
import com.nothomealone.resources.ic_chevron_down
import com.nothomealone.resources.ic_chevron_up
import com.nothomealone.resources.ic_chevrons_up_down
import com.nothomealone.resources.ic_circle_alert
import com.nothomealone.resources.ic_circle_check
import com.nothomealone.resources.ic_circle_dot
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_info
import com.nothomealone.resources.ic_loader_circle
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_rotate_ccw
import com.nothomealone.resources.ic_server
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.settings.Description
import com.nothomealone.settings.DescriptionList
import com.nothomealone.settings.InstallMethod
import com.nothomealone.settings.MutedText
import com.nothomealone.settings.ServerSettingsCard
import com.nothomealone.settings.SettingsSubSection
import com.nothomealone.settings.ValueText
import com.nothomealone.settings.moment
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.states.ScreenState
import com.nothomealone.states.clockTime
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.CommandField
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Menu
import com.nothomealone.ui.components.MenuItem
import com.nothomealone.ui.components.PickerField
import com.nothomealone.ui.components.ProgressBar
import com.nothomealone.ui.components.ProgressBarVariant
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel

/**
 * Settings › Updates (designs 15.2–15.7), pushed from Settings › Updates: [UpdatesContent] wired to [viewModel]. A
 * run is followed while the screen is started, so leaving it, or the app, stops asking the server; the run goes on
 * on the server, and coming back follows it from where it is. No live event says the overview changed, so coming
 * back loads it again. Whoever may not see it gets 11.14 from the screen that pushes it.
 */
@Composable
fun UpdatesScreen(
    navigator: ShellNavigator,
    viewModel: UpdatesViewModel = koinViewModel(),
    browserLauncher: BrowserLauncher = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val lifecycleOwner = LocalLifecycleOwner.current

    LaunchedEffect(viewModel, lifecycleOwner) {
        lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) { viewModel.followRuns() }
    }
    RefreshOnReturn(key = viewModel, refresh = viewModel::refresh)

    UpdatesContent(
        uiState = uiState,
        actions =
            remember(viewModel, navigator, browserLauncher) {
                UpdatesActions(
                    onBack = navigator::back,
                    onRefresh = viewModel::refresh,
                    onCheckNow = viewModel::checkNow,
                    onOpenReleaseNotes = { url -> browserLauncher.openInTab(url) },
                    onOpenCommit = { url -> browserLauncher.openInTab(url) },
                    onOpenDocs = { url -> browserLauncher.openInTab(url) },
                    onInstall = viewModel::install,
                    onSwitchBranch = viewModel::switchBranch,
                    onFollowAgain = viewModel::followAgain,
                    onDone = viewModel::done,
                )
            },
    )
}

/** What the screen's controls do: [UpdatesScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class UpdatesActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onCheckNow: () -> Unit = {},
    /** "Release notes on GitHub", in a Custom Tab. */
    val onOpenReleaseNotes: (String) -> Unit = {},
    /** The running build's commit, or in git mode the branch's latest, on GitHub, in a Custom Tab. */
    val onOpenCommit: (String) -> Unit = {},
    /** "How to set up git mode" on GitHub, in a Custom Tab. */
    val onOpenDocs: (String) -> Unit = {},
    val onInstall: () -> Unit = {},
    /** "Switch" with the branch picked, or "Switch to main", in git mode. */
    val onSwitchBranch: (String) -> Unit = {},
    /** "Try again" once following a run failed. */
    val onFollowAgain: () -> Unit = {},
    /** "Done" under a run's result. */
    val onDone: () -> Unit = {},
)

/**
 * Settings › Updates as drawn from [uiState], card for card as the web's page: the intro, Release with Check now,
 * and Update, which holds what can be done (15.2, 15.6, 15.7). While a run goes on (15.3) or once it ended (15.4)
 * the Update card leads, and while it goes on the screen stays on. Moments read in [timeZone].
 */
@Composable
internal fun UpdatesContent(
    uiState: UpdatesUiState,
    actions: UpdatesActions,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    // Here, not in the card: scrolled off screen, the list's item leaves the composition mid-run.
    if (uiState.card is UpdateCard.Progress) KeepScreenOn()
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.common_settings_sections_updates),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.overview,
                errorTitle = stringResource(Res.string.common_settings_updates_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { UpdatesSkeleton() },
                timeZone = timeZone,
            ) { overview ->
                val card = uiState.card
                RefreshableLists(onRefresh = actions.onRefresh) {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize().testTag("updates-list"),
                        contentPadding =
                            PaddingValues(
                                start = NhaSpacing.space4,
                                top = NhaSpacing.space4,
                                end = NhaSpacing.space4,
                                bottom = NhaSpacing.space4 + WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding(),
                            ),
                        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                    ) {
                        val leadsWithRun = card is UpdateCard.Progress || card is UpdateCard.Result
                        if (leadsWithRun) {
                            updateItem(overview, uiState, actions)
                            releaseItem(overview, uiState, actions, timeZone)
                        } else {
                            item(key = "intro") {
                                Text(
                                    text = stringResource(Res.string.common_settings_updates_intro),
                                    style = NhaTheme.typography.bodySm,
                                    color = NhaTheme.colors.mutedForeground,
                                )
                            }
                            releaseItem(overview, uiState, actions, timeZone)
                            updateItem(overview, uiState, actions)
                        }
                    }
                }
            }
        }
    }
}

private fun LazyListScope.releaseItem(
    overview: UpdatesOverview,
    uiState: UpdatesUiState,
    actions: UpdatesActions,
    timeZone: TimeZone,
) {
    item(key = "release") { ReleaseCard(overview, uiState, actions, timeZone) }
}

private fun LazyListScope.updateItem(
    overview: UpdatesOverview,
    uiState: UpdatesUiState,
    actions: UpdatesActions,
) {
    item(key = "update") { UpdateCardView(overview, uiState, actions) }
}

// Release (15.2)

@Composable
private fun ReleaseCard(
    overview: UpdatesOverview,
    uiState: UpdatesUiState,
    actions: UpdatesActions,
    timeZone: TimeZone,
) {
    val check = overview.check
    val latest = overview.latest
    // The run followed here is newer than the overview's until it loads again.
    val run =
        when (val card = uiState.card) {
            is UpdateCard.Progress -> card.run
            is UpdateCard.Result -> card.run
            else -> overview.run
        }
    val git = overview.git?.takeIf { overview.source == UpdateSource.Git }
    // In git mode the commits are the branch's repository's, when it is on GitHub.
    val commitRepository = if (git != null) githubRepository(git.repository) else overview.repository
    ServerSettingsCard(
        icon = Res.drawable.ic_info,
        title = stringResource(Res.string.common_settings_updates_release_title),
        modifier = Modifier.testTag("updates-release"),
    ) {
        if (git != null) GitSourceText(git)
        git?.returnedToMain?.let { returned ->
            Alert(
                text = stringResource(Res.string.common_settings_updates_git_returned_to_main, returned.branch),
                variant = AlertVariant.Info,
                modifier = Modifier.fillMaxWidth().testTag("git-returned-to-main"),
            )
        }
        val rows =
            buildList {
                add(
                    Description(stringResource(Res.string.common_settings_updates_release_running)) {
                        RunningVersion(overview.running)
                    },
                )
                overview.running.commit?.let { commit ->
                    add(
                        Description(stringResource(Res.string.common_settings_updates_release_commit)) {
                            val repository = commitRepository
                            CommitLink(
                                commit = commit,
                                onOpen = repository?.let { { actions.onOpenCommit(commitUrl(it, commit)) } },
                            )
                        },
                    )
                }
                overview.running.branch?.let { branch ->
                    add(
                        Description(stringResource(Res.string.common_settings_updates_release_branch)) {
                            ValueText(branch)
                        },
                    )
                }
                if (git != null) {
                    add(
                        Description(stringResource(Res.string.common_settings_updates_git_latest_commit)) {
                            val latestCommit = git.latestCommit
                            if (latestCommit == null) {
                                MutedText(stringResource(Res.string.common_settings_updates_git_no_commit))
                            } else {
                                CommitLink(
                                    commit = latestCommit,
                                    onOpen = commitRepository?.let { { actions.onOpenCommit(commitUrl(it, latestCommit)) } },
                                    testTag = "latest-commit-link",
                                )
                            }
                        },
                    )
                } else {
                    add(
                        Description(stringResource(Res.string.common_settings_updates_release_latest)) {
                            if (latest == null) {
                                ValueText(stringResource(Res.string.common_settings_updates_release_none_found))
                            } else {
                                LatestRelease(latest, onOpen = { actions.onOpenReleaseNotes(latest.url) })
                            }
                        },
                    )
                }
                add(
                    Description(stringResource(Res.string.common_settings_updates_release_last_check)) {
                        val checkedAt = if (git != null) git.checkedAt else check.lastCheckedAt
                        ValueText(
                            checkedAt?.let { moment(it, timeZone) }
                                ?: stringResource(Res.string.common_settings_updates_release_never),
                        )
                    },
                )
                check.lastFailedAt?.takeIf { git == null }?.let { failedAt ->
                    add(
                        Description(stringResource(Res.string.common_settings_updates_release_last_failure)) {
                            Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
                                ValueText(moment(failedAt, timeZone))
                                check.failure?.let { MutedText(stringResource(checkFailureText(it))) }
                            }
                        },
                    )
                }
                add(
                    Description(stringResource(Res.string.common_settings_updates_release_last_update)) {
                        if (run == null) {
                            ValueText(stringResource(Res.string.common_settings_updates_release_no_update_yet))
                        } else {
                            RunSummary(run, timeZone)
                        }
                    },
                )
            }
        DescriptionList(rows)
        git?.failure?.let { failure -> GitCheckFailed(failure, overview.repository, actions.onOpenDocs) }
        if (git != null) SwitchBranch(git, uiState.switchingTo, uiState.switchError, actions.onSwitchBranch)
        if (latest != null && latest.notes.isNotBlank()) ReleaseNotes(latest.notes)
        if (check.enabled) {
            Button(
                text =
                    stringResource(
                        if (uiState.checking) {
                            Res.string.common_settings_updates_check_running
                        } else {
                            Res.string.common_settings_updates_check_button
                        },
                    ),
                onClick = actions.onCheckNow,
                variant = ButtonVariant.Secondary,
                leadingIcon = Res.drawable.ic_refresh_cw,
                loading = uiState.checking,
                modifier = Modifier.testTag("check-now"),
            )
            uiState.checkError?.let { CheckNowAlert(it, timeZone) }
        } else {
            MutedText(stringResource(Res.string.common_settings_updates_check_off))
        }
    }
}

/** The running version, with the web's Development build badge when it was made from a branch. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RunningVersion(running: RunningRelease) {
    if (running.branch == null) {
        ValueText(running.version)
        return
    }
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        ValueText(running.version)
        Badge(text = stringResource(Res.string.common_settings_updates_dev_build_badge))
    }
}

/** The running build's short commit in monospace, a link to it on GitHub when [onOpen] is given. */
@Composable
private fun CommitLink(
    commit: String,
    onOpen: (() -> Unit)?,
    testTag: String = "commit-link",
) {
    val modifier =
        if (onOpen == null) {
            Modifier
        } else {
            Modifier.clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onOpen)
        }
    Text(
        text = commit.take(SHORT_COMMIT_LENGTH),
        style = NhaTheme.typography.mono,
        color = if (onOpen == null) NhaTheme.colors.foreground else NhaTheme.colors.indicator,
        modifier = modifier.testTag(testTag),
    )
}

private fun commitUrl(
    repository: String,
    commit: String,
): String = "https://github.com/$repository/commit/$commit"

private const val SHORT_COMMIT_LENGTH = 7

/**
 * `owner/name` of a git repository on GitHub, as config.env may name it: `https://github.com/o/r`,
 * `git@github.com:o/r` or `ssh://git@github.com/o/r`, each with or without `.git`; null for any other.
 */
internal fun githubRepository(url: String): String? =
    GITHUB_REPOSITORY.matchEntire(url.trim())?.let { "${it.groupValues[1]}/${it.groupValues[2]}" }

private val GITHUB_REPOSITORY =
    Regex("""^(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?/?$""")

/** The docs on setting a test instance up in git mode, in [repository], `owner/name`, the one releases come from. */
private fun gitSetupUrl(repository: String): String = "https://github.com/$repository/blob/main/docs/installation/git-mode.md"

/** "Updates from <branch> of <repository>", the branch in bold. */
@Composable
private fun GitSourceText(git: GitSource) {
    val text = stringResource(Res.string.common_settings_updates_git_source, BRANCH_MARK, git.repository)
    val parts = text.split(BRANCH_MARK)
    Text(
        text =
            buildAnnotatedString {
                parts.forEachIndexed { index, part ->
                    if (index > 0) withStyle(SpanStyle(fontWeight = NhaFontWeight.weightSemibold)) { append(git.branch) }
                    append(part)
                }
            },
        style = NhaTheme.typography.bodySm,
        color = NhaTheme.colors.foreground,
        modifier = Modifier.testTag("updates-git-source"),
    )
}

/** Stands for the branch while the sentence is put together, so it can be set in bold wherever the language puts it. */
private const val BRANCH_MARK = "\u0000"

/** The branch's last check failed, in the check's words, and how git mode is set up. */
@Composable
private fun GitCheckFailed(
    failure: String,
    repository: String?,
    onOpenDocs: (String) -> Unit,
) {
    Alert(
        text = stringResource(Res.string.common_settings_updates_git_check_failed, failure),
        variant = AlertVariant.Warning,
        modifier = Modifier.fillMaxWidth().testTag("git-check-failed"),
        footer =
            repository?.let {
                {
                    ExternalLink(
                        text = stringResource(Res.string.common_settings_updates_git_setup_link),
                        onOpen = { onOpenDocs(gitSetupUrl(it)) },
                        modifier = Modifier.testTag("git-setup-link"),
                    )
                }
            },
    )
}

/**
 * Switches the branch updates build, as the web's SwitchBranch: a picker of the remote's other branches it may switch
 * to with Switch, and Switch to main off main; while the server switches, which branch it fetches; a refusal in place.
 * Nothing installs: the new branch's latest commit is then Update's.
 */
@Composable
private fun SwitchBranch(
    git: GitSource,
    switchingTo: String?,
    error: SwitchBranchError?,
    onSwitch: (String) -> Unit,
) {
    val others = git.branches.filter { it != git.branch }
    // Picked again once the switch lands, as the overview then names another branch.
    var chosen by rememberSaveable(git.branch) { mutableStateOf<String?>(null) }
    val picked = chosen?.takeIf { it in others }
    val switching = switchingTo != null
    if (others.isNotEmpty()) {
        var open by remember { mutableStateOf(false) }
        Menu(
            expanded = open,
            onExpandedChange = { open = it },
            modifier = Modifier.fillMaxWidth(),
            anchor = {
                PickerField(
                    label = stringResource(Res.string.common_settings_updates_git_switch_label),
                    value = picked ?: stringResource(Res.string.common_settings_updates_git_switch_placeholder),
                    icon = Res.drawable.ic_chevrons_up_down,
                    onClick = { open = !open },
                    enabled = !switching,
                    modifier = Modifier.testTag("git-branch-picker"),
                )
            },
        ) {
            others.forEach { branch ->
                MenuItem(
                    text = branch,
                    onClick = {
                        chosen = branch
                        open = false
                    },
                    modifier = Modifier.testTag("git-branch-option"),
                )
            }
        }
        Button(
            text = stringResource(Res.string.common_settings_updates_git_switch_button),
            onClick = { picked?.let(onSwitch) },
            variant = ButtonVariant.Secondary,
            enabled = picked != null && !switching,
            loading = switching && switchingTo != MAIN_BRANCH,
            modifier = Modifier.testTag("git-switch"),
        )
    }
    if (switchingTo != null) {
        MutedText(stringResource(Res.string.common_settings_updates_git_switch_running, switchingTo))
    }
    if (error != null) {
        Alert(
            text = switchErrorText(error),
            variant = AlertVariant.Danger,
            modifier = Modifier.fillMaxWidth().testTag("git-switch-error"),
        )
    }
    if (git.branch != MAIN_BRANCH) {
        Button(
            text = stringResource(Res.string.common_settings_updates_git_switch_to_main),
            onClick = { onSwitch(MAIN_BRANCH) },
            variant = ButtonVariant.Secondary,
            enabled = !switching,
            loading = switchingTo == MAIN_BRANCH,
            modifier = Modifier.testTag("git-switch-to-main"),
        )
    }
}

private const val MAIN_BRANCH = "main"

/** Why switching to the error's branch was refused, in the web's words. */
@Composable
private fun switchErrorText(error: SwitchBranchError): String =
    when (val reason = error.reason) {
        SwitchBranchReason.MigrationsMissing -> {
            if (error.branch == MAIN_BRANCH) {
                stringResource(Res.string.common_settings_updates_git_switch_main_migrations_missing)
            } else {
                stringResource(Res.string.common_settings_updates_git_switch_migrations_missing, error.branch)
            }
        }

        is SwitchBranchReason.Failed -> {
            reason.detail?.let { stringResource(Res.string.common_settings_updates_git_switch_failed_because, it) }
                ?: stringResource(Res.string.common_settings_updates_git_switch_failed)
        }

        SwitchBranchReason.InProgress -> {
            stringResource(Res.string.common_settings_updates_git_switch_in_progress)
        }

        SwitchBranchReason.Unavailable -> {
            stringResource(Res.string.common_settings_updates_git_switch_unavailable)
        }

        is SwitchBranchReason.Other -> {
            stringResource(otherErrorText(reason.cause))
        }
    }

/** The latest release's version, and its notes on GitHub, a link out. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LatestRelease(
    latest: Release,
    onOpen: () -> Unit,
) {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        ValueText(latest.version)
        ExternalLink(
            text = stringResource(Res.string.common_settings_updates_release_notes_link),
            onOpen = onOpen,
            modifier = Modifier.testTag("release-notes-link"),
        )
    }
}

/** A link out, in the indicator's colour with its external-link icon. */
@Composable
private fun ExternalLink(
    text: String,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = Modifier.clickable(interactionSource = null, indication = null, role = Role.Button, onClick = onOpen).then(modifier),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.indicator)
        Icon(
            icon = Res.drawable.ic_external_link,
            contentDescription = null,
            size = NhaSpacing.space4,
            tint = NhaTheme.colors.indicator,
        )
    }
}

/** The release notes, folded under the list as the web's Disclosure: plain text from GitHub. */
@Composable
private fun ReleaseNotes(notes: String) {
    var open by rememberSaveable { mutableStateOf(false) }
    SettingsSubSection {
        Row(
            modifier =
                Modifier
                    .fillMaxWidth()
                    .clickable(interactionSource = null, indication = null, role = Role.Button, onClick = { open = !open })
                    .testTag("release-notes"),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = stringResource(Res.string.common_settings_updates_release_notes),
                style = NhaTheme.typography.label,
                color = NhaTheme.colors.foreground,
                modifier = Modifier.weight(1f),
            )
            Icon(
                icon = if (open) Res.drawable.ic_chevron_up else Res.drawable.ic_chevron_down,
                contentDescription = null,
                size = NhaSpacing.space5,
                tint = NhaTheme.colors.mutedForeground,
            )
        }
        if (open) {
            Text(text = notes, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.foreground)
        }
    }
}

private fun checkFailureText(failure: ReleaseCheckFailure): StringResource =
    when (failure) {
        ReleaseCheckFailure.Network -> Res.string.common_settings_updates_check_failure_network
        ReleaseCheckFailure.BadAnswer -> Res.string.common_settings_updates_check_failure_bad_answer
        ReleaseCheckFailure.RateLimited -> Res.string.common_settings_updates_check_failure_rate_limited
    }

/** The run's versions and when, its state's Badge, and why it ended as it did. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun RunSummary(
    run: UpdateRun,
    timeZone: TimeZone,
) {
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
            itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            ValueText(
                stringResource(
                    Res.string.common_settings_updates_release_run_versions,
                    run.fromVersion,
                    run.toVersion,
                    moment(run.finishedAt ?: run.startedAt, timeZone),
                ),
            )
            StateBadge(run.state)
        }
        run.reason?.let { MutedText(reasonText(it, run)) }
    }
}

@Composable
private fun StateBadge(state: UpdateRunState) {
    val (text, tone) =
        when (state) {
            UpdateRunState.Running -> Res.string.common_settings_updates_state_running to BadgeTone.Info
            UpdateRunState.Succeeded -> Res.string.common_settings_updates_state_succeeded to BadgeTone.Success
            UpdateRunState.RolledBack -> Res.string.common_settings_updates_state_rolled_back to BadgeTone.Warning
            UpdateRunState.Failed -> Res.string.common_settings_updates_state_failed to BadgeTone.Danger
            UpdateRunState.Interrupted -> Res.string.common_settings_updates_state_interrupted to BadgeTone.Danger
        }
    Badge(text = stringResource(text), tone = tone)
}

@Composable
private fun reasonText(
    reason: UpdateRunReason,
    run: UpdateRun,
): String =
    when (reason) {
        UpdateRunReason.SwitchedOff -> stringResource(Res.string.common_settings_updates_reason_switched_off)
        UpdateRunReason.Busy -> stringResource(Res.string.common_settings_updates_reason_busy)
        UpdateRunReason.Interrupted -> stringResource(Res.string.common_settings_updates_reason_interrupted)
        UpdateRunReason.BadRequest -> stringResource(Res.string.common_settings_updates_reason_bad_request)
        UpdateRunReason.DownloadMissing -> stringResource(Res.string.common_settings_updates_reason_download_missing)
        UpdateRunReason.BuildFailed -> stringResource(Res.string.common_settings_updates_reason_build_failed)
        UpdateRunReason.TooLarge -> stringResource(Res.string.common_settings_updates_reason_too_large)
        UpdateRunReason.NoSpace -> stringResource(Res.string.common_settings_updates_reason_no_space)
        UpdateRunReason.NoPinnedKeys -> stringResource(Res.string.common_settings_updates_reason_no_pinned_keys)
        UpdateRunReason.BadSignature -> stringResource(Res.string.common_settings_updates_reason_bad_signature)
        UpdateRunReason.ChecksumMismatch -> stringResource(Res.string.common_settings_updates_reason_checksum_mismatch)
        UpdateRunReason.NotNewer -> stringResource(Res.string.common_settings_updates_reason_not_newer)
        UpdateRunReason.SameCommit -> stringResource(Res.string.common_settings_updates_reason_same_commit)
        UpdateRunReason.WrongArchitecture -> stringResource(Res.string.common_settings_updates_reason_wrong_architecture)
        UpdateRunReason.UnsafeArchive -> stringResource(Res.string.common_settings_updates_reason_unsafe_archive)
        UpdateRunReason.MigrationsMissing -> stringResource(Res.string.common_settings_updates_reason_migrations_missing, run.toVersion)
        UpdateRunReason.RollbackUnsafe -> stringResource(Res.string.common_settings_updates_reason_rollback_unsafe, run.fromVersion)
        UpdateRunReason.BackupFailed -> stringResource(Res.string.common_settings_updates_reason_backup_failed)
        UpdateRunReason.InstallFailed -> stringResource(Res.string.common_settings_updates_reason_install_failed)
        UpdateRunReason.StartFailed -> stringResource(Res.string.common_settings_updates_reason_start_failed)
        UpdateRunReason.Unhealthy -> stringResource(Res.string.common_settings_updates_reason_unhealthy)
        UpdateRunReason.RollbackFailed -> stringResource(Res.string.common_settings_updates_reason_rollback_failed)
        UpdateRunReason.Unknown -> stringResource(Res.string.common_settings_updates_reason_unknown)
    }

/** Why Check now failed, as the web's alert under the card says it. */
@Composable
private fun CheckNowAlert(
    error: CheckNowError,
    timeZone: TimeZone,
) {
    val modifier = Modifier.fillMaxWidth().testTag("check-now-error")
    when (error) {
        is CheckNowError.RateLimited -> {
            val text =
                error.retryAt?.let { stringResource(Res.string.common_settings_updates_check_rate_limited, clockTime(it, timeZone)) }
                    ?: stringResource(Res.string.common_settings_updates_check_rate_limited_soon)
            Alert(text = text, variant = AlertVariant.Warning, modifier = modifier)
        }

        CheckNowError.ChecksOff -> {
            Alert(text = stringResource(Res.string.common_settings_updates_check_off), variant = AlertVariant.Info, modifier = modifier)
        }

        is CheckNowError.Other -> {
            Alert(text = stringResource(otherErrorText(error.cause)), variant = AlertVariant.Danger, modifier = modifier)
        }
    }
}

/** Any other failure: the server refused, or couldn't be reached. */
private fun otherErrorText(cause: Exception): StringResource =
    if (cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable

// Update (15.2–15.7)

@Composable
private fun UpdateCardView(
    overview: UpdatesOverview,
    uiState: UpdatesUiState,
    actions: UpdatesActions,
) {
    ServerSettingsCard(
        icon = Res.drawable.ic_download,
        title = stringResource(Res.string.common_settings_updates_update_title),
        modifier = Modifier.testTag("updates-update"),
    ) {
        when (val card = uiState.card) {
            is UpdateCard.Progress -> RunProgress(card.run, card.serverAway, git = overview.source == UpdateSource.Git)
            is UpdateCard.Result -> RunResult(card.run, actions.onDone)
            UpdateCard.Lost -> FollowAlert(stringResource(Res.string.common_settings_updates_mobile_lost), actions.onFollowAgain)
            is UpdateCard.FollowFailed -> FollowAlert(stringResource(Res.string.common_errors_generic), actions.onFollowAgain)
            null -> ActionFor(overview, uiState, actions.onInstall)
        }
    }
}

/** What can be done: about the latest release, or in git mode about the branch's latest commit. */
@Composable
private fun ActionFor(
    overview: UpdatesOverview,
    uiState: UpdatesUiState,
    onInstall: () -> Unit,
) {
    val git = overview.git?.takeIf { overview.source == UpdateSource.Git }
    if (git == null) Action(overview, uiState, onInstall) else GitAction(overview, git, uiState, onInstall)
}

/** What this install can do about the latest release, by its install method and availability, in the web's order. */
@Composable
private fun Action(
    overview: UpdatesOverview,
    uiState: UpdatesUiState,
    onInstall: () -> Unit,
) {
    val latest = overview.latest
    val developmentBuild = overview.running.branch != null
    val upToDate = latest != null && !overview.newer
    // A development build is offered no releases, so its notice stands in for the up-to-date text.
    val upToDateText =
        @Composable {
            when {
                developmentBuild -> MutedText(stringResource(Res.string.common_settings_updates_dev_build_notice))
                latest != null && overview.older -> OlderLatest(overview.running.version, latest.version)
                upToDate -> BodyText(stringResource(Res.string.common_settings_updates_up_to_date))
            }
        }
    when {
        overview.installMethod == InstallMethod.Container -> {
            upToDateText()
            ContainerUpdate(overview)
        }

        overview.run?.state == UpdateRunState.Interrupted -> {
            Interrupted()
        }

        overview.availability == UpdateAvailability.SwitchedOff -> {
            upToDateText()
            SwitchedOff(overview.repository)
        }

        overview.availability != UpdateAvailability.Available -> {
            upToDateText()
            if (!developmentBuild) {
                MutedText(
                    stringResource(
                        if (overview.availability == UpdateAvailability.ChecksOff) {
                            Res.string.common_settings_updates_checks_off
                        } else {
                            Res.string.common_settings_updates_unsupported
                        },
                    ),
                )
            }
        }

        latest != null && overview.newer -> {
            InstallUpdate(
                text = stringResource(Res.string.common_settings_updates_install_newer, latest.version),
                button = stringResource(Res.string.common_settings_updates_install_button),
                installing = uiState.installing,
                error = uiState.installError,
                git = false,
                onInstall = onInstall,
            )
        }

        upToDate || developmentBuild -> {
            upToDateText()
        }

        else -> {
            MutedText(stringResource(Res.string.common_settings_updates_no_release))
        }
    }
}

/**
 * What a test instance in git mode can do about its branch's latest commit: [Action]'s order, with the branch's
 * words, then the last build's warning.
 */
@Composable
private fun GitAction(
    overview: UpdatesOverview,
    git: GitSource,
    uiState: UpdatesUiState,
    onInstall: () -> Unit,
) {
    val statusText =
        @Composable {
            when {
                git.latestCommit == null -> MutedText(stringResource(Res.string.common_settings_updates_git_no_commit))
                !overview.newer -> BodyText(stringResource(Res.string.common_settings_updates_git_up_to_date))
            }
        }
    val latestVersion = git.latestVersion
    when {
        overview.run?.state == UpdateRunState.Interrupted -> {
            Interrupted()
        }

        overview.availability == UpdateAvailability.SwitchedOff -> {
            statusText()
            // The one-liner would install a release over the test instance, so only the switch is offered.
            SwitchedOff(repository = null)
        }

        overview.availability != UpdateAvailability.Available -> {
            statusText()
            MutedText(
                stringResource(
                    if (overview.availability == UpdateAvailability.ChecksOff) {
                        Res.string.common_settings_updates_checks_off
                    } else {
                        Res.string.common_settings_updates_unsupported
                    },
                ),
            )
        }

        overview.newer && git.latestCommit != null && latestVersion != null -> {
            InstallUpdate(
                text = stringResource(Res.string.common_settings_updates_git_new_commit, latestVersion),
                button = stringResource(Res.string.common_settings_updates_git_button),
                installing = uiState.installing,
                error = uiState.installError,
                git = true,
                onInstall = onInstall,
            )
        }

        else -> {
            statusText()
        }
    }
    git.buildWarning?.let { warning ->
        Alert(
            text = stringResource(Res.string.common_settings_updates_git_build_warning, warning),
            variant = AlertVariant.Warning,
            modifier = Modifier.fillMaxWidth().testTag("git-build-warning"),
        )
    }
}

/** Why a latest release older than the one running isn't offered: Settings never goes back. */
@Composable
private fun OlderLatest(
    running: String,
    latest: String,
) {
    BodyText(
        stringResource(
            if (running.contains('-')) {
                Res.string.common_settings_updates_older_latest_beta
            } else {
                Res.string.common_settings_updates_older_latest
            },
            running,
            latest,
        ),
    )
}

/** 15.6: a server in a container is updated by pulling its image. */
@Composable
private fun ContainerUpdate(overview: UpdatesOverview) {
    Alert(
        title = stringResource(Res.string.common_settings_updates_container_title),
        text = stringResource(Res.string.common_settings_updates_container_body),
        variant = AlertVariant.Info,
        modifier = Modifier.fillMaxWidth().testTag("updates-container"),
    )
    val latest = overview.latest
    if (overview.newer && !overview.sameTrack && latest != null) {
        BodyText(stringResource(Res.string.common_settings_updates_container_new_major, latest.version))
    }
    UpdateCommand(COMPOSE_PULL)
    UpdateCommand(COMPOSE_UP)
}

/** Updating from Settings is switched off on the server: the command that switches it on, and the one-liner. */
@Composable
private fun SwitchedOff(repository: String?) {
    MutedText(stringResource(Res.string.common_settings_updates_switched_off_body))
    UpdateCommand(UPDATE_FROM_UI_ON)
    if (repository != null) UpdateCommand(oneLiner(repository))
}

/** 15.7: the last run stopped half-way; the recovery command finishes it. */
@Composable
private fun Interrupted() {
    Alert(
        title = stringResource(Res.string.common_settings_updates_interrupted_title),
        text = stringResource(Res.string.common_settings_updates_interrupted_body),
        variant = AlertVariant.Danger,
        modifier = Modifier.fillMaxWidth().testTag("updates-interrupted"),
    )
    UpdateCommand(UPDATE_RECOVER)
}

@Composable
private fun InstallUpdate(
    text: String,
    button: String,
    installing: Boolean,
    error: InstallError?,
    git: Boolean,
    onInstall: () -> Unit,
) {
    BodyText(text)
    if (error != null) {
        val notLatest =
            if (git) Res.string.common_settings_updates_install_not_latest_commit else Res.string.common_settings_updates_install_not_latest
        val text =
            when (error) {
                InstallError.InProgress -> Res.string.common_settings_updates_install_in_progress
                InstallError.NotNewer -> Res.string.common_settings_updates_install_not_newer
                InstallError.NotLatest -> notLatest
                InstallError.SameCommit -> Res.string.common_settings_updates_install_same_commit
                InstallError.Unavailable -> Res.string.common_settings_updates_install_unavailable
                is InstallError.Other -> otherErrorText(error.cause)
            }
        Alert(text = stringResource(text), variant = AlertVariant.Danger, modifier = Modifier.fillMaxWidth().testTag("install-error"))
    }
    Button(
        text = if (installing) stringResource(Res.string.common_settings_updates_install_starting) else button,
        onClick = onInstall,
        leadingIcon = Res.drawable.ic_download,
        loading = installing,
        modifier = Modifier.testTag("install-update"),
    )
}

/** 15.3: the run's step, on the web's ProgressBar and as the list of steps; [UpdatesContent] keeps the screen on meanwhile. */
@Composable
private fun RunProgress(
    run: UpdateRun,
    serverAway: Boolean,
    git: Boolean,
) {
    // While the server is away it restarts: into the new release, or back into the one before.
    val step = if (serverAway && run.step != UpdateRunStep.RollingBack) UpdateRunStep.Restarting else run.step
    val index = stepIndex(step)
    val label =
        if (index == null) {
            stringResource(Res.string.common_settings_updates_step_rolling_back)
        } else {
            stringResource(
                Res.string.common_settings_updates_run_step_of,
                index.toString(),
                UPDATE_STEP_COUNT.toString(),
                stringResource(stepText(step)),
            )
        }
    Column(modifier = Modifier.fillMaxWidth().testTag("update-progress"), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        Text(
            text = stringResource(Res.string.common_settings_updates_run_installing, run.toVersion),
            style = NhaTheme.typography.label,
            color = NhaTheme.colors.foreground,
        )
        ProgressBar(
            progress = index?.let { it.toFloat() / UPDATE_STEP_COUNT },
            contentDescription = label,
            variant = if (index == null) ProgressBarVariant.Warning else ProgressBarVariant.Default,
        )
        MutedText(label)
    }
    if (index == null) {
        Text(
            text = stringResource(Res.string.common_settings_updates_run_rolling_back),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.warningForeground,
        )
    } else {
        // In git mode the server builds the branch where it downloads a release.
        StepList(index, if (git || run.step == UpdateRunStep.Building) GIT_RUN_STEPS else RUN_STEPS)
    }
    if (step == UpdateRunStep.Restarting) {
        Alert(
            text = stringResource(Res.string.common_settings_updates_run_restarting),
            icon = Res.drawable.ic_server,
            modifier = Modifier.fillMaxWidth().testTag("update-restarting"),
        )
    }
}

/** The five steps of a run, each done before [current] ticked. */
@Composable
private fun StepList(
    current: Int,
    steps: List<UpdateRunStep>,
) {
    val colors = NhaTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
        steps.forEachIndexed { position, step ->
            val number = position + 1
            val (icon, tint) =
                when {
                    number < current -> Res.drawable.ic_circle_check to colors.successForeground
                    number == current -> Res.drawable.ic_loader_circle to colors.indicator
                    else -> Res.drawable.ic_circle_dot to colors.subtleForeground
                }
            Row(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.testTag(if (number < current) "step-done" else "step"),
            ) {
                Icon(icon = icon, contentDescription = null, size = NhaSpacing.space5, tint = tint)
                Text(
                    text = stringResource(stepText(step)),
                    style = NhaTheme.typography.bodySm,
                    color = if (number <= current) colors.foreground else colors.mutedForeground,
                )
            }
        }
    }
}

private val RUN_STEPS =
    listOf(UpdateRunStep.Downloading, UpdateRunStep.Checking, UpdateRunStep.BackingUp, UpdateRunStep.Installing, UpdateRunStep.Restarting)

private val GIT_RUN_STEPS = listOf(UpdateRunStep.Building) + RUN_STEPS.drop(1)

private fun stepText(step: UpdateRunStep): StringResource =
    when (step) {
        UpdateRunStep.Downloading -> Res.string.common_settings_updates_step_downloading
        UpdateRunStep.Building -> Res.string.common_settings_updates_step_building
        UpdateRunStep.Checking -> Res.string.common_settings_updates_step_checking
        UpdateRunStep.BackingUp -> Res.string.common_settings_updates_step_backing_up
        UpdateRunStep.Installing -> Res.string.common_settings_updates_step_installing
        UpdateRunStep.Restarting -> Res.string.common_settings_updates_step_restarting
        UpdateRunStep.RollingBack -> Res.string.common_settings_updates_step_rolling_back
    }

/** 15.4: how the run ended, then "Done"; an interrupted one is 15.7. */
@Composable
private fun RunResult(
    run: UpdateRun,
    onDone: () -> Unit,
) {
    if (run.state == UpdateRunState.Interrupted) {
        Interrupted()
    } else {
        val colors = NhaTheme.colors
        val (icon, background, tint) =
            when (run.state) {
                UpdateRunState.Succeeded -> Triple(Res.drawable.ic_circle_check, colors.successSubtle, colors.successForeground)
                UpdateRunState.RolledBack -> Triple(Res.drawable.ic_rotate_ccw, colors.warningSubtle, colors.warningForeground)
                else -> Triple(Res.drawable.ic_circle_alert, colors.destructiveSubtle, colors.destructiveText)
            }
        val text =
            when (run.state) {
                UpdateRunState.Succeeded -> Res.string.common_settings_updates_mobile_succeeded
                UpdateRunState.RolledBack -> Res.string.common_settings_updates_result_rolled_back
                else -> Res.string.common_settings_updates_result_failed
            }
        Row(
            modifier = Modifier.fillMaxWidth().testTag("update-result"),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            ResultTile(icon, background, tint)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                StateBadge(run.state)
                BodyText(stringResource(text, run.toVersion))
            }
        }
        run.reason?.let { MutedText(reasonText(it, run)) }
        if (run.reason == UpdateRunReason.RollbackFailed) UpdateCommand(UPDATE_RECOVER)
    }
    Button(
        text = stringResource(Res.string.common_settings_updates_mobile_done),
        onClick = onDone,
        variant = ButtonVariant.Secondary,
        modifier = Modifier.testTag("update-done"),
    )
}

/** The result's icon on its tone, as the design's 48 dp tile. */
@Composable
private fun ResultTile(
    icon: DrawableResource,
    background: Color,
    tint: Color,
) {
    Box(
        modifier = Modifier.size(NhaSpacing.space12).background(background, RoundedCornerShape(NhaRadius.md)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon = icon, contentDescription = null, size = NhaSpacing.space6, tint = tint)
    }
}

/** Following the run stopped: why, and "Try again". */
@Composable
private fun FollowAlert(
    text: String,
    onFollowAgain: () -> Unit,
) {
    Alert(
        text = text,
        variant = AlertVariant.Danger,
        modifier = Modifier.fillMaxWidth().testTag("update-follow-error"),
        footer = {
            Button(
                text = stringResource(Res.string.mobile_states_try_again),
                onClick = onFollowAgain,
                variant = ButtonVariant.Secondary,
            )
        },
    )
}

@Composable
private fun BodyText(text: String) {
    Text(text = text, style = NhaTheme.typography.body, color = NhaTheme.colors.foreground)
}

/** A server command to copy, with its Copy button in the web's words. */
@Composable
private fun UpdateCommand(command: String) {
    CommandField(
        command = command,
        copyLabel = stringResource(Res.string.common_settings_updates_copy_command),
        copiedLabel = stringResource(Res.string.common_settings_updates_copied),
        copyFailedText = stringResource(Res.string.common_settings_updates_copy_failed),
        modifier = Modifier.fillMaxWidth(),
    )
}

/** The intro and the two cards' outlines, while the overview first loads (design 11.1). */
@Composable
private fun UpdatesSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.common_settings_sections_updates)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4).testTag("updates-skeleton"),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space4))
            Skeleton(modifier = Modifier.fillMaxWidth(INTRO_END_WIDTH).height(NhaSpacing.space4))
            SKELETON_ROWS.forEach { rows ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
                        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                    ) {
                        Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(SKELETON_LINE))
                        repeat(rows) {
                            Skeleton(modifier = Modifier.fillMaxWidth(ROW_WIDTH).height(NhaSpacing.space3))
                        }
                    }
                }
            }
        }
    }
}

private val SKELETON_LINE: Dp = NhaSpacing.space5
private val SKELETON_ROWS = listOf(4, 2)
private const val INTRO_END_WIDTH = 0.6f
private const val TITLE_WIDTH = 0.4f
private const val ROW_WIDTH = 0.8f
