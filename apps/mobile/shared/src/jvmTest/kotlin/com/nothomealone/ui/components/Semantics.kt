package com.nothomealone.ui.components

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import com.nothomealone.ui.theme.MinimumTouchTarget
import kotlin.test.assertTrue

/** Matches a node with the given [role], as screen readers announce it. */
fun hasRole(role: Role): SemanticsMatcher = SemanticsMatcher.expectValue(SemanticsProperties.Role, role)

/** Matches a node whose semantics error is [message], as screen readers announce it. */
fun hasError(message: String): SemanticsMatcher = SemanticsMatcher.expectValue(SemanticsProperties.Error, message)

/**
 * Asserts the node's hit area is at least [MinimumTouchTarget] each way (docs/mobile-app/decisions/0014).
 *
 * It reads the node's laid-out bounds: the desktop test API has no `assertTouchWidthIsAtLeast`, and
 * the touch bounds Compose reports are already widened to its own minimum for any clickable node, so
 * they would pass a control that lays itself out smaller than the target.
 */
fun SemanticsNodeInteraction.assertMinimumTouchTarget(): SemanticsNodeInteraction {
    val node = fetchSemanticsNode()
    val bounds = node.boundsInRoot
    with(node.layoutInfo.density) {
        val width = bounds.width.toDp()
        val height = bounds.height.toDp()
        assertTrue(width >= MinimumTouchTarget, "The hit area is $width wide, less than $MinimumTouchTarget")
        assertTrue(height >= MinimumTouchTarget, "The hit area is $height high, less than $MinimumTouchTarget")
    }
    return this
}
