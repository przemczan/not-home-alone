package com.nothomealone.documents.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.DocumentSummary
import com.nothomealone.documents.data.ExpiryState
import com.nothomealone.documents.data.expiryStateOf
import com.nothomealone.documents.ui.document.expiryDateText
import com.nothomealone.documents.ui.document.whoSeesText
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_users
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.AvatarStack
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.DesignSurface
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LocalDesignSurface
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.stringResource

/** A document in the list, among what the field found and on Today: its category, when it expires and who else sees it. */
@Composable
internal fun DocumentRow(
    document: DocumentSummary,
    people: DocumentPeople,
    today: LocalDate,
    onOpen: () -> Unit,
    tag: String = documentRowTag(document.id),
) {
    val state = expiryStateOf(document.expiresOn, today)
    ScreenRow(
        title = document.title,
        supporting = secondLine(document, state, today),
        emphasis = if (state == ExpiryState.Expired) RowEmphasis.Wrong else RowEmphasis.Plain,
        lead = { LeadTile(document.category.icon) },
        trailing = { SeenBy(document, people) },
        onClick = onOpen,
        modifier = Modifier.testTag(tag),
    )
}

/** A document's row in the list or on Today, for tests. */
internal fun documentRowTag(documentId: String): String = "document-row-$documentId"

/** "Expires in 12 days · Car"; the group already says that one is later, and the tile the category of one that expired. */
@Composable
private fun secondLine(
    document: DocumentSummary,
    state: ExpiryState,
    today: LocalDate,
): String {
    val category = stringResource(document.category.label)
    val date = document.expiresOn ?: return category
    return when (state) {
        ExpiryState.Soon -> "${timeLeftText(date, today)} · $category"
        ExpiryState.Expired, ExpiryState.LongExpired -> expiryDateText(document, today)
        ExpiryState.Later, ExpiryState.NoDate -> "${dateText(date).resolve()} · $category"
    }
}

/** A lock, the whole family, or the faces of the others who see it, which screen readers hear in words. */
@Composable
private fun SeenBy(
    document: DocumentSummary,
    people: DocumentPeople,
) {
    val whoSees = whoSeesText(document, people)
    val others = people.seers(document).filterNot { it.isYou }
    if (document.sharing != DocumentSharing.Chosen || others.isEmpty()) {
        Icon(
            icon = if (document.sharing == DocumentSharing.Family) Res.drawable.ic_users else Res.drawable.ic_lock,
            contentDescription = whoSees,
            size = NhaSpacing.space4Point5,
            tint = NhaTheme.colors.mutedForeground,
        )
        return
    }
    val inPanel = LocalDesignSurface.current == DesignSurface.Dock
    AvatarStack(
        members = others.map { AvatarStackMember(it.name, memberColor(it.member?.colour), it.member?.avatarUrl) },
        ring = if (inPanel) NhaTheme.colors.popover else NhaTheme.colors.page,
        modifier = Modifier.clearAndSetSemantics { contentDescription = whoSees },
    )
}
