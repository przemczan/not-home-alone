package com.nothomealone.madethrough

import androidx.compose.runtime.Composable
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_made_through_added_by
import com.nothomealone.resources.common_made_through_added_by_member
import com.nothomealone.resources.common_made_through_changed_by
import com.nothomealone.resources.common_made_through_changed_by_member
import com.nothomealone.resources.common_made_through_unknown_member
import com.nothomealone.resources.ic_bot
import com.nothomealone.resources.ic_plug
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.RowMark
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/** A robot for an assistant, a plug for Home Assistant and other apps. */
val ThroughConnection.icon: DrawableResource
    get() = if (memberId == null) Res.drawable.ic_plug else Res.drawable.ic_bot

/** "Added by Anna through Claude", or "Added by Home Assistant"; null for none, and until the [members] an assistant's words name load. */
@Composable
fun addedThroughText(
    connection: ThroughConnection?,
    members: Collection<Member>,
): String? {
    if (connection == null) return null
    if (connection.memberId == null) return stringResource(Res.string.common_made_through_added_by, connection.name)
    val name = nameOf(connection.memberId, members) ?: return null
    return stringResource(Res.string.common_made_through_added_by_member, name, connection.name)
}

/** "Changed by Anna through Claude", as [addedThroughText]. */
@Composable
fun changedThroughText(
    connection: ThroughConnection?,
    members: Collection<Member>,
): String? {
    if (connection == null) return null
    if (connection.memberId == null) return stringResource(Res.string.common_made_through_changed_by, connection.name)
    val name = nameOf(connection.memberId, members) ?: return null
    return stringResource(Res.string.common_made_through_changed_by_member, name, connection.name)
}

/** What the family calls the member an assistant acted as; null while no [members] are loaded, as a family is never empty. */
@Composable
private fun nameOf(
    memberId: String,
    members: Collection<Member>,
): String? {
    if (members.isEmpty()) return null
    return members.firstOrNull { it.id == memberId }?.let { greetingName(it.displayName) }
        ?: stringResource(Res.string.common_made_through_unknown_member)
}

/** The mark at the end of a row whose item was last made through a connection, its words spoken; null for any other. */
@Composable
fun madeThroughMark(
    item: MadeThrough,
    members: Collection<Member>,
): RowMark? {
    val connection = item.changed ?: item.added ?: return null
    val text = if (item.changed != null) changedThroughText(connection, members) else addedThroughText(connection, members)
    return text?.let { RowMark(connection.icon, it) }
}

/**
 * What the open item was added through, then what it was last changed through, each over its time where the item keeps
 * one. Nothing for an item no connection made.
 */
@Composable
fun MadeThroughRows(
    item: MadeThrough,
    members: Collection<Member>,
    addedAt: String? = null,
    changedAt: String? = null,
) {
    item.added?.let { connection ->
        addedThroughText(connection, members)?.let { DetailRow(text = it, icon = connection.icon, supporting = addedAt) }
    }
    item.changed?.let { connection ->
        changedThroughText(connection, members)?.let { DetailRow(text = it, icon = connection.icon, supporting = changedAt) }
    }
}
