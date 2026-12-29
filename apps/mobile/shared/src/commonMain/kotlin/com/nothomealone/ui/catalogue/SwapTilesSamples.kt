package com.nothomealone.ui.catalogue

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.mobile_catalogue_design_dairy
import com.nothomealone.resources.mobile_catalogue_design_milk
import com.nothomealone.resources.mobile_catalogue_design_produce
import com.nothomealone.resources.mobile_catalogue_swap_tiles_can_move
import com.nothomealone.resources.mobile_catalogue_swap_tiles_can_swap
import com.nothomealone.resources.mobile_catalogue_swap_tiles_cannot_swap
import com.nothomealone.resources.mobile_catalogue_swap_tiles_kept
import com.nothomealone.resources.mobile_catalogue_swap_tiles_picked
import com.nothomealone.resources.mobile_catalogue_swap_tiles_stays
import com.nothomealone.ui.components.LiftedTile
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.SwapDragState
import com.nothomealone.ui.components.SwapFace
import com.nothomealone.ui.components.SwapLift
import com.nothomealone.ui.components.SwapLook
import com.nothomealone.ui.components.SwapPlace
import com.nothomealone.ui.components.SwapTiles
import com.nothomealone.ui.components.swapArea
import com.nothomealone.ui.components.swapCell
import org.jetbrains.compose.resources.stringResource

/** Three tiles to swap by dragging or with two taps, then how a tile looks in each state. */
@Composable
internal fun SwapTilesSamples() {
    PanelSample {
        TilesToSwap()
        OptionTiles(
            listOf(
                SwapLook.CanMove to Res.string.mobile_catalogue_swap_tiles_can_move,
                SwapLook.Stays to Res.string.mobile_catalogue_swap_tiles_stays,
                SwapLook.Kept to Res.string.mobile_catalogue_swap_tiles_kept,
                SwapLook.Picked to Res.string.mobile_catalogue_swap_tiles_picked,
                SwapLook.CanSwap to Res.string.mobile_catalogue_swap_tiles_can_swap,
                SwapLook.CannotSwap to Res.string.mobile_catalogue_swap_tiles_cannot_swap,
            ).map { (look, name) ->
                val label = stringResource(name)
                OptionTile(label, Res.drawable.ic_pin, swap = SwapPlace(look, spoken = label), onClick = {})
            },
        )
    }
}

@Composable
private fun TilesToSwap() {
    val faces =
        mapOf(
            "milk" to SwapFace(stringResource(Res.string.mobile_catalogue_design_milk), Res.drawable.ic_shopping_basket),
            "dairy" to SwapFace(stringResource(Res.string.mobile_catalogue_design_dairy), Res.drawable.ic_pin),
            "produce" to SwapFace(stringResource(Res.string.mobile_catalogue_design_produce), Res.drawable.ic_history),
        )
    val drag = remember { SwapDragState() }
    var order by remember { mutableStateOf(faces.keys.toList()) }
    var picked by remember { mutableStateOf<String?>(null) }

    fun swap(
        one: String,
        other: String,
    ) {
        order =
            order.map {
                when (it) {
                    one -> other
                    other -> one
                    else -> it
                }
            }
        picked = null
    }

    fun lookOf(key: String): SwapLook {
        val moving = drag.lifted ?: picked
        return when {
            moving == null -> SwapLook.CanMove
            key == drag.lifted -> SwapLook.Left
            key == picked -> SwapLook.Picked
            key == drag.over -> SwapLook.Under
            else -> SwapLook.CanSwap
        }
    }

    val tiles =
        SwapTiles(
            state = drag,
            lift = SwapLift.OnMove,
            canSwap = { one, other -> one != other },
            onLift = { picked = null },
            onSwap = ::swap,
            face = { faces[it] },
        )
    Box(modifier = Modifier.swapArea(tiles)) {
        OptionTiles(
            order.map { key ->
                val face = faces.getValue(key)
                OptionTile(
                    label = face.label,
                    icon = face.icon,
                    swap = SwapPlace(lookOf(key), spoken = face.label),
                    modifier = Modifier.swapCell(drag, key),
                    onClick = {
                        when (val first = picked) {
                            null -> picked = key
                            key -> picked = null
                            else -> swap(first, key)
                        }
                    },
                )
            },
        )
        LiftedTile(tiles)
    }
}
