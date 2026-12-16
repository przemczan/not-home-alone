package com.nothomealone.shell

import androidx.compose.foundation.Image
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.UnstyledButton
import com.nothomealone.auth.SignedInMember
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_account_menu_label
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.logo_mark_dark
import com.nothomealone.resources.logo_mark_light
import com.nothomealone.resources.notifications_bell_label
import com.nothomealone.resources.notifications_bell_label_with_unread
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Count
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaMemberColor
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.painterResource
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * What the shell gives every tab root's top bar (docs/mobile-app/decisions/0013): the bell's unread count
 * and what it opens, the signed-in member's avatar and the account sheet it opens, and the [banners] shown
 * under the bar, such as the offline and deprecation banners a later part adds.
 */
data class ShellChrome(
    val member: SignedInMember,
    /** Where the member's avatar photo loads from, null for their initials. */
    val avatarPhotoUrl: String?,
    val unreadNotifications: Int,
    val onOpenNotifications: () -> Unit,
    val onOpenAccount: () -> Unit,
    val banners: @Composable () -> Unit = {},
)

val LocalShellChrome = compositionLocalOf<ShellChrome> { error("A tab root's top bar is drawn inside the shell only") }

/**
 * A tab root's top bar: the [title], the screen's own [actions], then the bell with its unread count and
 * the account avatar, with the shell's banners under it. With [logo], as on Today, the logo mark stands
 * before the title, which is then the family's name (design-system 0010).
 */
@Composable
fun TabRootTopBar(
    title: String,
    modifier: Modifier = Modifier,
    logo: Boolean = false,
    actions: @Composable RowScope.() -> Unit = {},
) {
    val chrome = LocalShellChrome.current
    Column(modifier = modifier.fillMaxWidth()) {
        TopBar(
            title = title,
            navigation = if (logo) ({ LogoMark() }) else null,
            actions = {
                actions()
                Bell(count = chrome.unreadNotifications, onClick = chrome.onOpenNotifications)
                AccountButton(member = chrome.member, photoUrl = chrome.avatarPhotoUrl, onClick = chrome.onOpenAccount)
            },
            modifier = Modifier.fillMaxWidth(),
        )
        chrome.banners()
    }
}

@Composable
private fun Bell(
    count: Int,
    onClick: () -> Unit,
) {
    val label =
        if (count > 0) {
            pluralStringResource(Res.plurals.notifications_bell_label_with_unread, count, count)
        } else {
            stringResource(Res.string.notifications_bell_label)
        }
    Box {
        IconButton(icon = Res.drawable.ic_bell, contentDescription = label, onClick = onClick)
        if (count > 0) {
            // The button's label says the count already.
            Count(
                count = count,
                modifier =
                    Modifier
                        .align(Alignment.TopEnd)
                        .offset(x = -NhaSpacing.space1, y = NhaSpacing.space1)
                        .clearAndSetSemantics {},
            )
        }
    }
}

@Composable
private fun AccountButton(
    member: SignedInMember,
    photoUrl: String?,
    onClick: () -> Unit,
) {
    val label = stringResource(Res.string.common_account_menu_label, member.displayName)
    val interactionSource = remember { MutableInteractionSource() }
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        modifier =
            Modifier
                .size(MinimumTouchTarget)
                .nhaFocusRing(interactionSource, CircleShape)
                .semantics { contentDescription = label },
    ) {
        Avatar(
            name = member.displayName,
            color = memberColor(member.colour),
            size = AvatarSize.Sm,
            photoUrl = photoUrl,
            modifier = Modifier.clearAndSetSemantics {},
        )
    }
}

/** The logo mark in the colours that read on the bar, before Today's family name. */
@Composable
private fun LogoMark() {
    val dark = NhaTheme.colors.card.luminance() < HALF
    Image(
        painter = painterResource(if (dark) Res.drawable.logo_mark_dark else Res.drawable.logo_mark_light),
        contentDescription = null,
        modifier = Modifier.padding(start = NhaSpacing.space3).size(NhaSpacing.space7),
    )
}

/** The member colour named [name], such as `teal`; teal when it has none yet. */
@Composable
fun memberColor(name: String?): NhaMemberColor {
    val members = NhaTheme.colors.members
    return when (name) {
        "red" -> members.red
        "orange" -> members.orange
        "yellow" -> members.yellow
        "green" -> members.green
        "blue" -> members.blue
        "violet" -> members.violet
        "pink" -> members.pink
        else -> members.teal
    }
}

private const val HALF = 0.5f
