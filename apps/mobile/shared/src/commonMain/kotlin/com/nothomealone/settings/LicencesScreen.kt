package com.nothomealone.settings

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_settings_mobile_find_library
import com.nothomealone.resources.accounts_settings_mobile_getting_licences
import com.nothomealone.resources.accounts_settings_mobile_libraries
import com.nothomealone.resources.accounts_settings_mobile_licences
import com.nothomealone.resources.accounts_settings_mobile_licences_unavailable
import com.nothomealone.resources.accounts_settings_mobile_licences_unavailable_title
import com.nothomealone.resources.accounts_settings_mobile_no_library_matches
import com.nothomealone.resources.accounts_settings_mobile_open_website
import com.nothomealone.resources.accounts_settings_mobile_other_libraries
import com.nothomealone.resources.accounts_settings_mobile_read_licence
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_scale
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.text.isFoundBy
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.RowArrow
import com.nothomealone.ui.components.RowsSection
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionMoreRow
import com.nothomealone.ui.components.SectionedList
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.screenPanel
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/** The app's libraries, read once from the build's list; null while it is read, a failure when the build has none. */
@Composable
internal fun rememberLibraries(openSourceLibraries: OpenSourceLibraries): Result<List<OpenSourceLibrary>>? {
    val read by produceState<Result<List<OpenSourceLibrary>>?>(null, openSourceLibraries) {
        value =
            try {
                Result.success(openSourceLibraries.libraries())
            } catch (missing: OpenSourceLibrariesMissing) {
                Result.failure(missing)
            }
    }
    return read
}

/** About › Licences: [LicencesContent] with every library the app ships. */
@Composable
internal fun LicencesScreen(
    navigator: ShellNavigator,
    openSourceLibraries: OpenSourceLibraries = koinInject(),
    browserLauncher: BrowserLauncher = koinInject(),
) {
    val read = rememberLibraries(openSourceLibraries)
    LicencesContent(
        libraries = read?.getOrNull(),
        onBack = navigator::back,
        onOpen = { browserLauncher.openInTab(it) },
        unavailable = read?.isFailure == true,
    )
}

/**
 * Each library with its licences, by letter, a spinner while the list is read, and a message when it is
 * [unavailable]. The dock finds one by name, and one opens from it with its licence.
 */
@Composable
internal fun LicencesContent(
    libraries: List<OpenSourceLibrary>?,
    onBack: () -> Unit,
    onOpen: (String) -> Unit,
    unavailable: Boolean = false,
) {
    var opened by remember { mutableStateOf<OpenSourceLibrary?>(null) }
    val find = rememberFindText()
    ScreenLayout(
        title = stringResource(Res.string.accounts_settings_mobile_licences),
        status = licencesStatus(libraries, unavailable),
        onBack = onBack,
        dock = { dock ->
            Dock(
                state = dock,
                panel =
                    screenPanel {
                        opened?.let { libraryPanel(it, onOpen, onClose = { opened = null }) }
                            ?: if (find.open && libraries != null) foundLibrariesPanel(find, libraries, onPick = { opened = it }) else null
                    },
            ) {
                DockFieldRow(
                    state = find.input,
                    onFocus = find::reopen,
                    placeholder =
                        stringResource(
                            if (unavailable) {
                                Res.string.accounts_settings_mobile_licences_unavailable_title
                            } else {
                                Res.string.accounts_settings_mobile_find_library
                            },
                        ),
                    enabled = !unavailable,
                )
            }
        },
    ) { padding ->
        when {
            unavailable -> {
                ScreenMessage(
                    icon = Res.drawable.ic_scale,
                    title = stringResource(Res.string.accounts_settings_mobile_licences_unavailable_title),
                    text = stringResource(Res.string.accounts_settings_mobile_licences_unavailable),
                    padding = padding,
                )
            }

            libraries == null -> {
                ScreenLoading(padding)
            }

            else -> {
                SectionedList(
                    sections = librarySections(libraries),
                    keyOf = OpenSourceLibrary::name,
                    padding = padding,
                ) { library -> LibraryRow(library, onClick = { opened = library }) }
            }
        }
    }
}

@Composable
private fun licencesStatus(
    libraries: List<OpenSourceLibrary>?,
    unavailable: Boolean,
): ScreenStatus =
    when {
        unavailable -> couldNotLoadStatus()
        libraries == null -> gettingStatus(Res.string.accounts_settings_mobile_getting_licences)
        else -> ScreenStatus(pluralStringResource(Res.plurals.accounts_settings_mobile_libraries, libraries.size, libraries.size))
    }

/** The [libraries] under their first letter, those that start with none last. */
@Composable
private fun librarySections(libraries: List<OpenSourceLibrary>): List<RowsSection<OpenSourceLibrary>> {
    val other = stringResource(Res.string.accounts_settings_mobile_other_libraries)
    return remember(libraries, other) {
        val byLetter = libraries.sortedBy { it.name.lowercase() }.groupBy { it.firstLetter }
        byLetter.keys.sortedWith(nullsLast()).map { letter ->
            val rows = byLetter.getValue(letter)
            RowsSection(key = "letter-${letter ?: "none"}", title = letter?.toString() ?: other, rows = rows, count = rows.size)
        }
    }
}

@Composable
private fun LibraryRow(
    library: OpenSourceLibrary,
    onClick: () -> Unit,
) {
    ScreenRow(
        title = library.name,
        supporting = library.licenceNames,
        trailing = { RowArrow() },
        onClick = onClick,
    )
}

/** The letter it is listed under; null for one that starts with none. */
private val OpenSourceLibrary.firstLetter: Char? get() = name.firstOrNull()?.uppercaseChar()?.takeIf(Char::isLetter)

private val OpenSourceLibrary.licenceNames: String? get() = licences.joinToString().ifEmpty { null }

@Composable
private fun foundLibrariesPanel(
    find: FindText,
    libraries: List<OpenSourceLibrary>,
    onPick: (OpenSourceLibrary) -> Unit,
): DockPanel {
    val text = find.text
    val title = stringResource(Res.string.accounts_settings_mobile_find_library)
    val found = libraries.filter { it.name.isFoundBy(text) }
    return DockPanel(key = "libraries-found", title = title, onClose = find::close, keepsTyping = true) {
        val dock = LocalDockState.current
        var all by remember(text) { mutableStateOf(false) }
        val shown = if (all) found else found.take(FOUND_SHOWN)
        shown.forEach { library ->
            LibraryRow(library, onClick = {
                find.clear()
                dock.closeThen { onPick(library) }
            })
        }
        val hidden = found.size - shown.size
        if (hidden > 0) SectionMoreRow(hidden, stringResource(Res.string.accounts_settings_mobile_licences), onClick = { all = true })
        if (found.isEmpty()) PanelText(stringResource(Res.string.accounts_settings_mobile_no_library_matches))
    }
}

@Composable
private fun libraryPanel(
    library: OpenSourceLibrary,
    onOpen: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel =
    licencePanel(
        name = library.name,
        licence = library.licenceNames,
        text = library.licenceText,
        licenceUrl = library.licenceUrl,
        website = library.website,
        onOpen = onOpen,
        onClose = onClose,
    )

/**
 * A library or a source of the map as it opens from the dock: its [name] and [licence], the licence's own words or
 * what it covers as the [text], and its page as the wide button. With both a website and a licence's page, the
 * licence is a row over the text.
 */
@Composable
internal fun licencePanel(
    name: String,
    licence: String?,
    text: String?,
    licenceUrl: String?,
    website: String?,
    onOpen: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val page = website ?: licenceUrl
    val button = if (website != null) Res.string.accounts_settings_mobile_open_website else Res.string.accounts_settings_mobile_read_licence
    return DockPanel(
        key = "licence-$name",
        title = name,
        onClose = onClose,
        row =
            page?.let {
                {
                    DockButtonRow(
                        text = stringResource(button),
                        icon = Res.drawable.ic_external_link,
                        onClick = { onOpen(it) },
                        main = false,
                    )
                }
            },
    ) {
        PanelTitle(name, supporting = licence)
        if (website != null && licenceUrl != null) {
            OptionRow(
                text = stringResource(Res.string.accounts_settings_mobile_read_licence),
                icon = Res.drawable.ic_scale,
                onClick = { onOpen(licenceUrl) },
            )
        }
        if (text != null) PanelText(text)
    }
}
