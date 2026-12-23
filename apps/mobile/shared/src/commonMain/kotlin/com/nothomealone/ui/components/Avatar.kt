package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImagePainter
import coil3.compose.rememberAsyncImagePainter
import com.composeunstyled.Text
import com.composeunstyled.UnstyledAvatar
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_avatar_anna
import com.nothomealone.resources.mobile_catalogue_avatar_jan
import com.nothomealone.resources.mobile_catalogue_avatar_ola
import com.nothomealone.resources.mobile_catalogue_avatar_tomek
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaMemberColor
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** The size of an [Avatar]: its diameter and the size of its initials. */
enum class AvatarSize(
    internal val diameter: Dp,
    internal val fontSize: TextUnit,
) {
    /** 24 dp: avatar stacks and chips. */
    Xs(NhaSpacing.space6, NhaFontSize.textSm),

    /** 32 dp: message authors and dense rows. */
    Sm(NhaSpacing.space8, NhaFontSize.textSm),

    /** 40 dp: list rows. */
    Md(NhaSpacing.space10, NhaFontSize.textMd),

    /** 48 dp. */
    Lg(NhaSpacing.space12, NhaFontSize.textLg),

    /** 64 dp: profile headers. */
    Xl(NhaSpacing.space16, NhaFontSize.text2xl),

    /** 96 dp: the profile photo editor. */
    Xxl(NhaSpacing.space24, NhaFontSize.text4xl),
}

/** This size at the default font scale, whatever the phone's is. */
@Composable
internal fun TextUnit.atAnyFontScale(): TextUnit = with(LocalDensity.current) { value.dp.toSp() }

/**
 * A member's avatar on Unstyled Avatar: their photo from [photoUrl], loaded through Coil, or their
 * initials in their [color]'s text tone on its tint, inside a ring in its strong tone. The initials
 * show while the photo loads and when it fails. They keep their size at large text, as the
 * circle does, so they are never cut off. A [newPhoto] still on its way to the server shows from its bytes.
 * Screen readers say the member's [name].
 */
@Composable
fun Avatar(
    name: String,
    color: NhaMemberColor,
    modifier: Modifier = Modifier,
    size: AvatarSize = AvatarSize.Md,
    photoUrl: String? = null,
    newPhoto: ByteArray? = null,
) {
    val painter = (newPhoto ?: photoUrl)?.let { rememberAsyncImagePainter(model = it, contentScale = ContentScale.Crop) }
    val photoState = painter?.state?.collectAsState()?.value
    val photoShown = photoState is AsyncImagePainter.State.Success
    val ringWidth = if (size == AvatarSize.Xs) NhaBorderWidth.borderWidth else NhaSpacing.space0Point5

    UnstyledAvatar(
        painter = painter,
        contentDescription = name,
        contentScale = ContentScale.Crop,
        modifier =
            modifier
                .size(size.diameter)
                .clip(CircleShape)
                .background(color.subtle)
                .border(ringWidth, color.color, CircleShape),
        underlay = {
            if (!photoShown) {
                Text(
                    text = initials(name),
                    style = NhaTheme.typography.label,
                    fontSize = size.fontSize.atAnyFontScale(),
                    fontWeight = NhaFontWeight.weightSemibold,
                    color = color.foreground,
                    textAlign = TextAlign.Center,
                    singleLine = true,
                )
            }
        },
    )
}

/** The first letters of the first two words of [name], upper-cased: "Anna Nowak" is "AN". */
internal fun initials(name: String): String =
    name
        .split(' ')
        .filter { it.isNotBlank() }
        .take(2)
        .joinToString(separator = "") { it.take(1) }
        .uppercase()

/** Avatars in every size, each in another member colour. */
@Composable
internal fun AvatarSamples() {
    val members = NhaTheme.colors.members
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        Avatar(name = stringResource(Res.string.mobile_catalogue_avatar_anna), color = members.blue, size = AvatarSize.Xxl)
        Avatar(name = stringResource(Res.string.mobile_catalogue_avatar_tomek), color = members.orange, size = AvatarSize.Xl)
        Avatar(name = stringResource(Res.string.mobile_catalogue_avatar_anna), color = members.blue, size = AvatarSize.Lg)
        Avatar(name = stringResource(Res.string.mobile_catalogue_avatar_tomek), color = members.orange, size = AvatarSize.Md)
        Avatar(name = stringResource(Res.string.mobile_catalogue_avatar_jan), color = members.green, size = AvatarSize.Sm)
        Avatar(name = stringResource(Res.string.mobile_catalogue_avatar_ola), color = members.pink, size = AvatarSize.Xs)
    }
}

@Preview
@Composable
private fun AvatarPreview() {
    ComponentPreview { AvatarSamples() }
}
