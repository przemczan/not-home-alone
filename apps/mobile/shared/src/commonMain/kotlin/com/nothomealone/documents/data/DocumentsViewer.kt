package com.nothomealone.documents.data

import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.modules.ModulePermission
import com.nothomealone.profile.Profile
import com.nothomealone.states.Offline
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onStart
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Clock

/** Who looks at the documents, and when: what every screen of Documents reads beside the documents themselves. */
data class DocumentsViewer(
    val people: DocumentPeople = DocumentPeople(emptyMap(), null, null),
    /** Today where the member is; null until the clock is read. */
    val today: LocalDate? = null,
    /** The member's own zone, else the family's: a renewal's day and a save's time are told in it. */
    val zone: TimeZone = TimeZone.UTC,
    /** Whether the member may add documents. */
    val mayAdd: Boolean = false,
    val offline: Boolean = false,
)

/** The [DocumentsViewer], again whenever any of it changes. */
fun documentsViewerOf(
    session: Flow<SessionState>,
    members: Flow<LoadState<List<Member>>>,
    withAccess: Flow<LoadState<List<DocumentMember>>>,
    permission: Flow<ModulePermission?>,
    profile: Flow<LoadState<Profile>>,
    familyZone: Flow<TimeZone>,
    offline: Flow<Offline?>,
    clock: Clock,
): Flow<DocumentsViewer> {
    val people =
        combine(
            members.map { (it as? LoadState.Content)?.data.orEmpty().associateBy(Member::id) },
            withAccess.map { (it as? LoadState.Content)?.data },
            session.map { (it as? SessionState.SignedIn)?.member?.id }.distinctUntilChanged(),
            ::DocumentPeople,
        )
    return combine(
        people,
        memberToday(profile, familyZone, clock).map<LocalDate, LocalDate?> { it }.onStart { emit(null) },
        memberZone(profile, familyZone),
        permission,
        offline,
    ) { who, today, zone, may, since ->
        DocumentsViewer(people = who, today = today, zone = zone, mayAdd = may == ModulePermission.Edit, offline = since != null)
    }.distinctUntilChanged()
}
