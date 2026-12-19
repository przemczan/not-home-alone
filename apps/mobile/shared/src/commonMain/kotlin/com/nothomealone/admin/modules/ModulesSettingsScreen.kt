package com.nothomealone.admin.modules

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.admin.data.ModuleSwitch
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_name
import com.nothomealone.resources.chat_name
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.common_settings_modules_cascade_body
import com.nothomealone.resources.common_settings_modules_cascade_cancel
import com.nothomealone.resources.common_settings_modules_cascade_confirm
import com.nothomealone.resources.common_settings_modules_cascade_title
import com.nothomealone.resources.common_settings_modules_empty
import com.nothomealone.resources.common_settings_modules_forbidden
import com.nothomealone.resources.common_settings_modules_intro
import com.nothomealone.resources.common_settings_modules_load_failed
import com.nothomealone.resources.common_settings_modules_needs
import com.nothomealone.resources.common_settings_modules_off
import com.nothomealone.resources.common_settings_modules_on
import com.nothomealone.resources.common_settings_modules_requires_off
import com.nothomealone.resources.common_settings_modules_title
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_layout_dashboard
import com.nothomealone.resources.ic_list_checks
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.resources.ic_trophy
import com.nothomealone.resources.notes_name
import com.nothomealone.resources.rewards_name
import com.nothomealone.resources.shopping_list_name
import com.nothomealone.resources.tasks_name
import com.nothomealone.settings.RowDivider
import com.nothomealone.settings.SettingsCard
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.DisabledAlpha
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.getPluralString
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/**
 * Settings › Modules (designs 14.8 and 14.14), pushed from Settings › Modules: [ModulesSettingsContent] wired to
 * [viewModel], its notices shown as snackbars. Whoever may not see it gets 11.14 from the screen that pushes it.
 */
@Composable
fun ModulesSettingsScreen(
    navigator: ShellNavigator,
    viewModel: ModulesSettingsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()

    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            launch { snackbar.show(noticeText(notice)) }
        }
    }

    ModulesSettingsContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            remember(viewModel, navigator) {
                ModulesSettingsActions(
                    onBack = navigator::back,
                    onRefresh = viewModel::refresh,
                    onSwitch = viewModel::onSwitch,
                    onSwitchOffConfirmed = viewModel::onSwitchOffConfirmed,
                    onSwitchOffDismissed = viewModel::onSwitchOffDismissed,
                )
            },
    )
}

private suspend fun noticeText(notice: ModulesNotice): String =
    when (notice) {
        is ModulesNotice.RequiresOff -> {
            val names = notice.moduleKeys.map { key -> moduleLabel(key).name?.let { getString(it) } ?: key }
            getPluralString(Res.plurals.common_settings_modules_requires_off, names.size, moduleList(names))
        }

        ModulesNotice.Forbidden -> {
            getString(Res.string.common_settings_modules_forbidden)
        }

        is ModulesNotice.Failed -> {
            getString(if (notice.cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable)
        }
    }

/** What the screen's controls do: [ModulesSettingsScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class ModulesSettingsActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onSwitch: (ModuleSwitch, Boolean) -> Unit = { _, _ -> },
    val onSwitchOffConfirmed: () -> Unit = {},
    val onSwitchOffDismissed: () -> Unit = {},
)

/**
 * Settings › Modules as drawn from [uiState]: the top bar, the intro and a card of the modules, each with its
 * icon, its name, "On", "Off" or what it needs, and its switch; over them 14.14 while it asks.
 */
@Composable
internal fun ModulesSettingsContent(
    uiState: ModulesSettingsUiState,
    actions: ModulesSettingsActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.common_settings_modules_title),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.modules,
                errorTitle = stringResource(Res.string.common_settings_modules_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { ModulesSkeleton() },
            ) { modules ->
                RefreshableLists(onRefresh = actions.onRefresh) {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize().testTag("modules-list"),
                        contentPadding =
                            PaddingValues(
                                start = NhaSpacing.space4,
                                top = NhaSpacing.space4,
                                end = NhaSpacing.space4,
                                bottom = NhaSpacing.space4 + WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding(),
                            ),
                        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                    ) {
                        item(key = "intro") {
                            Text(
                                text = stringResource(Res.string.common_settings_modules_intro),
                                style = NhaTheme.typography.bodySm,
                                color = NhaTheme.colors.mutedForeground,
                            )
                        }
                        item(key = "modules") {
                            if (modules.isEmpty()) {
                                SettingsCard {
                                    Text(
                                        text = stringResource(Res.string.common_settings_modules_empty),
                                        style = NhaTheme.typography.body,
                                        color = NhaTheme.colors.mutedForeground,
                                        modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4).testTag("modules-empty"),
                                    )
                                }
                            } else {
                                SettingsCard {
                                    modules.forEachIndexed { index, module ->
                                        if (index > 0) RowDivider()
                                        ModuleRow(
                                            module = module,
                                            needed = requiredOff(module, modules),
                                            on = uiState.shownOn(module),
                                            enabled = uiState.pending == null,
                                            onSwitch = { on -> actions.onSwitch(module, on) },
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
    val switchingOff = uiState.confirmingOff
    val name = switchingOff?.let { moduleName(it.module.key) }.orEmpty()
    val withIt = switchingOff?.withIt.orEmpty()
    Dialog(
        visible = switchingOff != null,
        title = stringResource(Res.string.common_settings_modules_cascade_title, name),
        text =
            pluralStringResource(
                Res.plurals.common_settings_modules_cascade_body,
                withIt.size.coerceAtLeast(1),
                moduleList(withIt.map { moduleName(it.key) }),
                name,
            ),
        confirm = DialogAction(stringResource(Res.string.common_settings_modules_cascade_confirm), actions.onSwitchOffConfirmed),
        dismiss = DialogAction(stringResource(Res.string.common_settings_modules_cascade_cancel), actions.onSwitchOffDismissed),
        destructive = true,
    )
}

/**
 * One module: its icon and name, "On", "Off", or "Needs {{modules}}" while a module it requires is off, when
 * its name and icon fade and so does its switch, which still answers a tap by saying what to switch on first.
 */
@Composable
private fun ModuleRow(
    module: ModuleSwitch,
    needed: List<ModuleSwitch>,
    on: Boolean,
    enabled: Boolean,
    onSwitch: (Boolean) -> Unit,
) {
    val colors = NhaTheme.colors
    val label = moduleLabel(module.key)
    val name = moduleName(module.key)
    val blocked = needed.isNotEmpty()
    val supporting =
        when {
            blocked -> {
                pluralStringResource(Res.plurals.common_settings_modules_needs, needed.size, moduleList(needed.map { moduleName(it.key) }))
            }

            module.on -> {
                stringResource(Res.string.common_settings_modules_on)
            }

            else -> {
                stringResource(Res.string.common_settings_modules_off)
            }
        }
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space18)
                .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2)
                .testTag("module-${module.key}"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            icon = label.icon,
            contentDescription = null,
            tint = if (blocked) colors.disabledForeground else colors.mutedForeground,
        )
        Column(modifier = Modifier.weight(1f)) {
            Text(text = name, style = NhaTheme.typography.body, color = if (blocked) colors.disabledForeground else colors.foreground)
            Text(text = supporting, style = NhaTheme.typography.bodySm, color = colors.mutedForeground)
        }
        Switch(
            checked = on,
            onCheckedChange = onSwitch,
            label = name,
            enabled = enabled,
            showLabel = false,
            modifier = (if (blocked && enabled) Modifier.alpha(DisabledAlpha) else Modifier).testTag("module-switch-${module.key}"),
        )
    }
}

/** Rows of an icon, two lines and a switch, while the modules first load (design 11.1). */
@Composable
private fun ModulesSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.common_settings_modules_title)) {
        Column(modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4)) {
            Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space10))
            repeat(SKELETON_ROWS) {
                Row(
                    modifier = Modifier.fillMaxWidth().heightIn(min = NhaSpacing.space18),
                    horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Skeleton(modifier = Modifier.size(NhaSpacing.space6))
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                        Skeleton(modifier = Modifier.fillMaxWidth(NAME_WIDTH).height(NhaSpacing.space4))
                        Skeleton(modifier = Modifier.fillMaxWidth(STATE_WIDTH).height(NhaSpacing.space3))
                    }
                    Skeleton(modifier = Modifier.size(width = NhaSpacing.space13, height = NhaSpacing.space8))
                }
            }
        }
    }
}

/** A module's name and icon as Settings › Modules shows it; [name] is null for a module the app doesn't know. */
internal class ModuleLabel(
    val name: StringResource?,
    val icon: DrawableResource,
)

/**
 * The module of [key]'s name and icon, as its tab has them; Rewards, which has no tab, its own. A module the app
 * doesn't know is named by its key, as on the web.
 */
internal fun moduleLabel(key: String): ModuleLabel =
    when (key) {
        ModuleKeys.SHOPPING_LIST -> ModuleLabel(Res.string.shopping_list_name, Res.drawable.ic_shopping_cart)
        ModuleKeys.CALENDAR -> ModuleLabel(Res.string.calendar_name, Res.drawable.ic_calendar)
        ModuleKeys.CHAT -> ModuleLabel(Res.string.chat_name, Res.drawable.ic_message_circle)
        ModuleKeys.TASKS -> ModuleLabel(Res.string.tasks_name, Res.drawable.ic_list_checks)
        ModuleKeys.NOTES -> ModuleLabel(Res.string.notes_name, Res.drawable.ic_notebook_pen)
        ModuleKeys.REWARDS -> ModuleLabel(Res.string.rewards_name, Res.drawable.ic_trophy)
        else -> ModuleLabel(null, Res.drawable.ic_layout_dashboard)
    }

@Composable
private fun moduleName(key: String): String = moduleLabel(key).name?.let { stringResource(it) } ?: key

/** Modules' names in one phrase, as "Tasks" or "Tasks, Notes". */
private fun moduleList(names: List<String>): String = names.joinToString(", ")

private const val SKELETON_ROWS = 6
private const val NAME_WIDTH = 0.4f
private const val STATE_WIDTH = 0.2f
