package com.nothomealone.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_licences
import com.nothomealone.resources.accounts_settings_mobile_licences_unavailable
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/**
 * About › Open-source licences: every library the app ships, read once from the build's list, or a line
 * saying it can't be read when the list is missing from the build.
 */
@Composable
internal fun LicencesScreen(
    navigator: ShellNavigator,
    openSourceLibraries: OpenSourceLibraries = koinInject(),
    browserLauncher: BrowserLauncher = koinInject(),
) {
    val read by produceState<Result<List<OpenSourceLibrary>>?>(null, openSourceLibraries) {
        value =
            try {
                Result.success(openSourceLibraries.libraries())
            } catch (missing: OpenSourceLibrariesMissing) {
                Result.failure(missing)
            }
    }
    LicencesContent(
        libraries = read?.getOrNull(),
        onBack = navigator::back,
        onOpen = { browserLauncher.openInTab(it) },
        unavailable = read?.isFailure == true,
    )
}

/**
 * Each library by name with its licences below, a spinner while the list is read, and an error when it
 * is [unavailable]. A library with a licence page or a website opens it in a Custom Tab.
 */
@Composable
internal fun LicencesContent(
    libraries: List<OpenSourceLibrary>?,
    onBack: () -> Unit,
    onOpen: (String) -> Unit,
    modifier: Modifier = Modifier,
    unavailable: Boolean = false,
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.accounts_settings_mobile_licences),
            navigation = { TopBarBackButton(onClick = onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            if (unavailable) {
                Alert(
                    text = stringResource(Res.string.accounts_settings_mobile_licences_unavailable),
                    variant = AlertVariant.Danger,
                    modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
                )
            } else if (libraries == null) {
                Spinner(modifier = Modifier.align(Alignment.Center))
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()),
                ) {
                    itemsIndexed(libraries, key = { index, library -> "$index ${library.name}" }) { index, library ->
                        if (index > 0) RowDivider()
                        ListRow(
                            title = library.name,
                            supportingText = library.licences.joinToString().ifEmpty { null },
                            trailing = if (library.url != null) ({ OpensWebIcon() }) else null,
                            onClick = library.url?.let { url -> { onOpen(url) } },
                        )
                    }
                }
            }
        }
    }
}
