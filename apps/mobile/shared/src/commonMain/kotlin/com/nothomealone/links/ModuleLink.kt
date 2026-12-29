package com.nothomealone.links

import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_links_untitled
import com.nothomealone.resources.common_modules_not_available_title
import com.nothomealone.resources.common_modules_switched_off_title
import com.nothomealone.resources.ic_circle_off
import com.nothomealone.resources.ic_link
import com.nothomealone.resources.ic_lock
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.ItemLink
import com.nothomealone.ui.components.ItemLinkNotOpen
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** A module as a link to one of its items shows it: its name and its tab's icon. */
data class LinkedModule(
    val name: StringResource?,
    val icon: DrawableResource?,
)

/** The modules the app knows, by key, for links to their items; the signed-in shell provides them. */
val LocalLinkedModules = staticCompositionLocalOf<Map<String, LinkedModule>> { emptyMap() }

fun linkedModulesOf(entries: List<ModuleEntry>): Map<String, LinkedModule> =
    entries.associate { it.key to LinkedModule(name = it.tab.label, icon = it.tab.icon) }

/** The module's name in the member's language, the key itself for a module the app doesn't know. */
@Composable
private fun moduleName(moduleKey: String): String = LocalLinkedModules.current[moduleKey]?.name?.let { stringResource(it) } ?: moduleKey

/**
 * A link to another module's item as a card: one that opens it ([onOpen], with its path) while the member
 * may, muted text saying why not otherwise. With no [onOpen], as in a form, the card names the item only.
 */
@Composable
fun ModuleLink(
    link: ResolvedLink,
    onOpen: ((path: String) -> Unit)?,
    modifier: Modifier = Modifier,
    onLongClick: (() -> Unit)? = null,
) {
    when (link) {
        is ResolvedLink.Available -> {
            ItemLink(
                title = moduleLinkLabel(link),
                moduleName = moduleName(link.moduleKey),
                icon = LocalLinkedModules.current[link.moduleKey]?.icon ?: Res.drawable.ic_link,
                onClick = onOpen?.let { open -> { open(link.path) } },
                modifier = modifier,
                onLongClick = onLongClick,
            )
        }

        is ResolvedLink.SwitchedOff -> {
            ItemLinkNotOpen(text = moduleLinkLabel(link), icon = Res.drawable.ic_circle_off, modifier = modifier)
        }

        is ResolvedLink.NotAvailable -> {
            ItemLinkNotOpen(text = moduleLinkLabel(link), icon = Res.drawable.ic_lock, modifier = modifier)
        }
    }
}

/**
 * A link to another module's item as a row in the dock's panel: the item over its module's name, which opens it
 * ([onOpen], with its path) while the member may, else why not.
 */
@Composable
fun ModuleLinkRow(
    link: ResolvedLink,
    onOpen: (path: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val available = link as? ResolvedLink.Available
    DetailRow(
        text = moduleLinkLabel(link),
        icon =
            when (link) {
                is ResolvedLink.Available -> LocalLinkedModules.current[link.moduleKey]?.icon ?: Res.drawable.ic_link
                is ResolvedLink.SwitchedOff -> Res.drawable.ic_circle_off
                is ResolvedLink.NotAvailable -> Res.drawable.ic_lock
            },
        modifier = modifier,
        supporting = available?.let { moduleName(it.moduleKey) },
        onClick = available?.let { { onOpen(it.path) } },
    )
}

/**
 * The link's one-line text, for a reply quote or a pin bar: the item's title ("Untitled" when it has none),
 * or why it can't be opened. Never a title the member may not see.
 */
@Composable
fun moduleLinkLabel(link: ResolvedLink): String =
    when (link) {
        is ResolvedLink.Available -> link.title.ifBlank { stringResource(Res.string.common_links_untitled) }
        is ResolvedLink.SwitchedOff -> stringResource(Res.string.common_modules_switched_off_title, moduleName(link.moduleKey))
        is ResolvedLink.NotAvailable -> stringResource(Res.string.common_modules_not_available_title)
    }
