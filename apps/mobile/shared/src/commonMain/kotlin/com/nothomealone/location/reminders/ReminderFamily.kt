package com.nothomealone.location.reminders

import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.Place
import com.nothomealone.location.sharing.YourSharing
import com.nothomealone.members.Member
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine

/** Who and where a member's reminders can be about: what their sentences are made from, and what the form offers. */
data class ReminderFamily(
    /** The signed-in member's id. */
    val meId: String? = null,
    /** Edit on Location, which a reminder about oneself needs. */
    val canEdit: Boolean = false,
    /** The family's places; null until they load. */
    val places: List<Place>? = null,
    /** Everyone the map shows the member, themselves too; null until they load. */
    val onMap: List<MemberOnMap>? = null,
    val members: List<Member> = emptyList(),
    /** The member's own location, which a reminder about them needs; null until it loads. */
    val yourLocation: YourSharing? = null,
    /** The places, the people or the member's own location didn't load, so what is null stays so until "Try again". */
    val failed: Boolean = false,
) {
    val me: Member? get() = members.find { it.id == meId } ?: onMap?.find { it.isYou }?.member

    /** The others a reminder can be about: whoever the map shows, sharing now or not. */
    val others: List<Member> get() = onMap.orEmpty().filterNot { it.isYou }.map { it.member }

    fun placeNamed(placeId: String): Place? = places?.find { it.id == placeId }

    /** The person's name; empty for one the family's list doesn't hold. */
    fun nameOf(memberId: String): String = (members + others).find { it.id == memberId }?.displayName.orEmpty()
}

/** [ReminderFamily] as it loads and changes. */
fun reminderFamily(
    repository: LocationRepository,
    membersRepository: MembersRepository,
    session: Flow<SessionState>,
    permission: Flow<ModulePermission?>,
    yourLocation: Flow<LoadState<YourSharing>>,
): Flow<ReminderFamily> {
    val family =
        combine(
            repository.places,
            repository.membersOnMap,
            membersRepository.members,
            session,
            permission,
        ) { places, onMap, members, signedIn, modulePermission ->
            ReminderFamily(
                meId = (signedIn as? SessionState.SignedIn)?.member?.id,
                canEdit = modulePermission == ModulePermission.Edit,
                places = (places as? LoadState.Content)?.data,
                onMap = (onMap as? LoadState.Content)?.data,
                members = (members as? LoadState.Content)?.data.orEmpty(),
                failed = places is LoadState.Error || onMap is LoadState.Error,
            )
        }
    return combine(family, yourLocation) { loaded, yours ->
        loaded.copy(yourLocation = (yours as? LoadState.Content)?.data, failed = loaded.failed || yours is LoadState.Error)
    }
}
