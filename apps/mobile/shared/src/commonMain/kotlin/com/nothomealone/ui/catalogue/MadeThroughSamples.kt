package com.nothomealone.ui.catalogue

import androidx.compose.runtime.Composable
import com.nothomealone.madethrough.MadeThrough
import com.nothomealone.madethrough.MadeThroughRows
import com.nothomealone.madethrough.ThroughConnection
import com.nothomealone.madethrough.madeThroughMark
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_shopping_basket
import com.nothomealone.resources.mobile_catalogue_avatar_ola
import com.nothomealone.resources.mobile_catalogue_design_app
import com.nothomealone.resources.mobile_catalogue_design_assistant
import com.nothomealone.resources.mobile_catalogue_design_delete_text
import com.nothomealone.resources.mobile_catalogue_design_milk
import com.nothomealone.resources.mobile_catalogue_design_milk_amount
import com.nothomealone.resources.mobile_catalogue_design_swimming
import com.nothomealone.resources.mobile_catalogue_design_swimming_place
import com.nothomealone.resources.mobile_catalogue_design_time
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.ScreenRow
import org.jetbrains.compose.resources.stringResource

/** What an assistant and Home Assistant made: the mark at a row's end, also beside a long title, and the lines on the open item. */
@Composable
internal fun MadeThroughSamples() {
    val ola = stringResource(Res.string.mobile_catalogue_avatar_ola)
    val members = listOf(Member(OLA, ola, "violet", avatarUrl = null, state = MemberState.Active))
    val assistant = ThroughConnection("assistant", stringResource(Res.string.mobile_catalogue_design_assistant), memberId = OLA)
    val app = ThroughConnection("app", stringResource(Res.string.mobile_catalogue_design_app), memberId = null)
    val lead = @Composable { LeadTile(Res.drawable.ic_shopping_basket) }
    PageSample {
        ScreenRow(
            title = stringResource(Res.string.mobile_catalogue_design_milk),
            value = stringResource(Res.string.mobile_catalogue_design_milk_amount),
            mark = madeThroughMark(MadeThrough(added = assistant), members),
            lead = lead,
            onClick = {},
        )
        ScreenRow(
            title = stringResource(Res.string.mobile_catalogue_design_swimming),
            supporting = stringResource(Res.string.mobile_catalogue_design_swimming_place),
            mark = madeThroughMark(MadeThrough(added = app), members),
            lead = lead,
            onClick = {},
        )
        ScreenRow(
            title = stringResource(Res.string.mobile_catalogue_design_delete_text),
            value = stringResource(Res.string.mobile_catalogue_design_milk_amount),
            mark = madeThroughMark(MadeThrough(added = assistant, changed = app), members),
            lead = lead,
            onClick = {},
        )
        MadeThroughRows(
            item = MadeThrough(added = app, changed = assistant),
            members = members,
            addedAt = stringResource(Res.string.mobile_catalogue_design_time),
        )
    }
}

private const val OLA = "ola"
