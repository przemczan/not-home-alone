package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_file_image
import com.nothomealone.ui.theme.NhaFontSize
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/** How many pictures a row of the grid holds. */
internal const val PICTURE_GRID_COLUMNS = 3

/** One picture of a [pictureGrid] or of [LargePictures]: its [label] says what a tap does and to which one. */
class GridPicture(
    val label: String,
    /** Where its thumbnail loads from, or the whole request for it; null shows the [fallback] icon. */
    val model: Any?,
    val fallback: DrawableResource,
    val video: Boolean = false,
    val onClick: () -> Unit,
)

/**
 * [pictures] in a screen's list as squares, three to a row, in one block with round corners; each is drawn as
 * [picture] says. A row is an item of the list, so however many there are, only those in view are loaded.
 */
internal fun <T> LazyListScope.pictureGrid(
    pictures: List<T>,
    keyOf: (T) -> String,
    picture: @Composable (T) -> GridPicture,
) {
    val rows = pictures.chunked(PICTURE_GRID_COLUMNS)
    itemsIndexed(rows, key = { _, row -> "pictures-${keyOf(row.first())}" }, contentType = { _, _ -> "pictures" }) { index, row ->
        PictureGridRow(row.map { picture(it) }, first = index == 0, last = index == rows.lastIndex)
    }
}

/** One row of a [pictureGrid], round at the top when it is the [first] and at the bottom when it is the [last]. */
@Composable
internal fun PictureGridRow(
    pictures: List<GridPicture>,
    first: Boolean,
    last: Boolean,
) {
    val top = if (first) NhaRadius.xl else NhaSpacing.space0
    val bottom = if (last) NhaRadius.xl else NhaSpacing.space0
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(horizontal = DesignLook.sidePadding)
                .padding(top = NhaSpacing.space1)
                .clip(RoundedCornerShape(topStart = top, topEnd = top, bottomStart = bottom, bottomEnd = bottom)),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
    ) {
        pictures.forEach { PictureButton(it, Modifier.weight(1f).aspectRatio(1f)) }
        repeat(PICTURE_GRID_COLUMNS - pictures.size) { Spacer(Modifier.weight(1f)) }
    }
}

/**
 * The few [pictures] a screen is about, such as a document's photos, larger than in a grid, in one block with round
 * corners: two to a row, and one alone in its row as wide as the page.
 */
@Composable
internal fun LargePictures(
    pictures: List<GridPicture>,
    modifier: Modifier = Modifier,
) {
    val height = if (pictures.size == 1) SinglePictureHeight else LargePictureHeight
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(horizontal = DesignLook.sidePadding, vertical = NhaSpacing.space2)
                .clip(RoundedCornerShape(NhaRadius.xl)),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
    ) {
        pictures.chunked(2).forEach { row ->
            Row(modifier = Modifier.height(height), horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
                row.forEach { PictureButton(it, Modifier.weight(1f).fillMaxHeight()) }
            }
        }
    }
}

private val LargePictureHeight = NhaSpacing.space16 * 2
private val SinglePictureHeight = NhaSpacing.space24 * 2

/**
 * [urls]' pictures side by side in one block with round corners, only to be seen, such as those about to be sent. At
 * most three places: past that, two pictures and how many more there are. Screen readers hear the [label] alone.
 */
@Composable
internal fun PictureStrip(
    urls: List<String?>,
    label: String,
    modifier: Modifier = Modifier,
) {
    val shown = if (urls.size > PICTURE_GRID_COLUMNS) urls.take(PICTURE_GRID_COLUMNS - 1) else urls
    val more = urls.size - shown.size
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(horizontal = DesignLook.sidePadding, vertical = NhaSpacing.space1)
                .height(PictureStripHeight)
                .clip(RoundedCornerShape(NhaRadius.xl))
                .clearAndSetSemantics { contentDescription = label },
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
    ) {
        shown.forEach { url -> StripPlace { Thumbnail(model = url, fallback = Res.drawable.ic_file_image, video = false) } }
        if (more > 0) {
            StripPlace {
                Text(
                    text = "+$more",
                    style = NhaTheme.typography.sectionTitle.copy(fontSize = NhaFontSize.textXl),
                    color = NhaTheme.colors.foreground,
                )
            }
        }
    }
}

private val PictureStripHeight = NhaSpacing.space14 * 2

@Composable
private fun RowScope.StripPlace(content: @Composable () -> Unit) {
    Box(
        modifier = Modifier.weight(1f).fillMaxHeight().background(DesignLook.fill),
        contentAlignment = Alignment.Center,
    ) { content() }
}

@Composable
private fun PictureButton(
    picture: GridPicture,
    modifier: Modifier,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    UnstyledButton(
        onClick = picture.onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(NhaSpacing.space0),
        modifier =
            modifier
                .nhaFocusRing(interactionSource, RectangleShape)
                .background(if (pressed) NhaTheme.colors.accentPressed else DesignLook.fill)
                .semantics { contentDescription = picture.label },
    ) {
        Thumbnail(model = picture.model, fallback = picture.fallback, video = picture.video)
    }
}
