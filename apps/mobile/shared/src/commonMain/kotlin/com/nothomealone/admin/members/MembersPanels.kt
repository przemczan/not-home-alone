package com.nothomealone.admin.members

import androidx.compose.runtime.Composable
import com.nothomealone.admin.data.Invitation
import com.nothomealone.admin.issuedLinkPanel
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_members_mobile_add_typed
import com.nothomealone.resources.accounts_members_mobile_family_and_modules
import com.nothomealone.resources.accounts_members_mobile_find
import com.nothomealone.resources.accounts_members_mobile_no_match
import com.nothomealone.resources.accounts_members_mobile_your_profile
import com.nothomealone.resources.accounts_members_title
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_user
import com.nothomealone.settings.PhoneClock
import com.nothomealone.text.foldForSearch
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.closeThen
import org.jetbrains.compose.resources.stringResource

/** What the screen itself has open in its dock; the form, the question and the new link are the ViewModel's. */
internal sealed interface MembersPanel {
    data object Options : MembersPanel

    data class OpenInvitation(
        val id: String,
    ) : MembersPanel

    data class InvitationOptions(
        val id: String,
    ) : MembersPanel
}

/** The panel open, a new link before all else; one about an invitation closes once that is gone. */
@Composable
internal fun membersPanel(
    uiState: MembersUiState,
    opened: MembersPanel?,
    actions: MembersActions,
    clock: PhoneClock,
    onOpen: (MembersPanel?) -> Unit,
): DockPanel? {
    fun invitation(id: String): Invitation? = uiState.openInvitations.find { it.id == id }

    uiState.issued?.let { return issuedLinkPanel(it, clock, onShare = actions.onShareLink, onClose = actions.onIssuedClosed) }
    if (uiState.confirmingRevoke != null) return takeBackQuestion(actions)
    uiState.addForm?.let { return addMemberPanel(it, uiState.familyLanguage, actions) }
    return when (opened) {
        null -> {
            null
        }

        MembersPanel.Options -> {
            optionsPanel(uiState, actions, onClose = { onOpen(null) })
        }

        is MembersPanel.OpenInvitation -> {
            invitation(opened.id)?.let { invitationPanel(it, uiState, actions, clock, onOpen) }
        }

        is MembersPanel.InvitationOptions -> {
            invitation(opened.id)?.let { invitationOptionsPanel(it, uiState, actions, onOpen) }
        }
    }
}

@Composable
private fun optionsPanel(
    uiState: MembersUiState,
    actions: MembersActions,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.accounts_members_title)
    return DockPanel(key = MembersPanel.Options, title = title, onClose = onClose) {
        PanelTitle(title)
        if (uiState.mayOpenFamily) {
            OptionRow(
                text = stringResource(Res.string.accounts_members_mobile_family_and_modules),
                icon = Res.drawable.ic_house,
                value = uiState.familyName,
                onClick = closeThen(actions.onOpenFamily),
            )
        }
        actions.onOpenProfile?.let {
            OptionRow(
                text = stringResource(Res.string.accounts_members_mobile_your_profile),
                icon = Res.drawable.ic_user,
                onClick = closeThen(it),
            )
        }
    }
}

/** Over the field while the viewer types: who has that name, username or email, then adding them. */
@Composable
internal fun foundMembersPanel(
    find: FindText,
    uiState: MembersUiState,
    clock: PhoneClock,
    onPick: (MembersItem) -> Unit,
    onAdd: (String) -> Unit,
): DockPanel {
    val text = find.text
    val found = foundMembers(uiState, text).take(FOUND_SHOWN)
    return DockPanel(
        key = "members-found",
        title = stringResource(Res.string.accounts_members_mobile_find),
        onClose = find::close,
        keepsTyping = true,
    ) {
        val dock = LocalDockState.current
        found.forEach { item ->
            MembersItemRow(item, uiState.viewerId, clock, onClick = {
                find.clear()
                dock.closeThen { onPick(item) }
            })
        }
        if (found.isEmpty()) NoMatchText(stringResource(Res.string.accounts_members_mobile_no_match, text))
        if (uiState.addChoices.any) {
            OptionRow(
                text = stringResource(Res.string.accounts_members_mobile_add_typed, text),
                icon = Res.drawable.ic_plus,
                onClick = {
                    find.clear()
                    dock.closeThen { onAdd(text) }
                },
            )
        }
    }
}

private fun foundMembers(
    uiState: MembersUiState,
    typed: String,
): List<MembersItem> {
    val folded = foldForSearch(typed)

    fun matches(text: String?): Boolean = text != null && folded in foldForSearch(text)
    return uiState.family.filter { matches(it.displayName) || matches(it.username) }.map(MembersItem::Person) +
        uiState.openInvitations.filter { matches(it.email) }.map(MembersItem::Invited)
}
