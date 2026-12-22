package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaMemberColor
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing

/** One person in a [FaceRow], with a word or two on how they are, such as "At school". */
class Face(
    val name: String,
    val color: NhaMemberColor,
    val status: String,
    val photoUrl: String? = null,
    val onClick: () -> Unit,
)

/** People side by side, each with their name and status under their avatar; it scrolls sideways when they don't fit. */
@Composable
fun FaceRow(
    faces: List<Face>,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space1Point5),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
    ) {
        faces.forEach { FaceButton(it) }
    }
}

@Composable
private fun FaceButton(face: Face) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val shape = RoundedCornerShape(NhaRadius.lg)
    val width = NhaSpacing.space18 + NhaSpacing.space2
    UnstyledButton(
        onClick = face.onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(NhaSpacing.space0),
        modifier =
            Modifier
                .width(if (largeText) width * 2 else width)
                .nhaFocusRing(interactionSource, shape)
                .clip(shape)
                .background(if (pressed) DesignLook.fill else Color.Transparent),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(vertical = NhaSpacing.space1),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Avatar(
                name = face.name,
                color = face.color,
                size = AvatarSize.Lg,
                photoUrl = face.photoUrl,
                // The name is read from the text under it.
                modifier = Modifier.padding(bottom = NhaSpacing.space1Point5).clearAndSetSemantics {},
            )
            FaceLine(face.name, NhaTheme.colors.foreground, NhaFontWeight.weightMedium)
            FaceLine(face.status, NhaTheme.colors.mutedForeground, NhaFontWeight.weightRegular)
        }
    }
}

@Composable
private fun FaceLine(
    text: String,
    color: Color,
    weight: FontWeight,
) {
    Text(
        text = text,
        style = NhaTheme.typography.bodySm,
        fontWeight = weight,
        color = color,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
}
