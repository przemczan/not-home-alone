package com.nothomealone.location.phone

import com.nothomealone.api.models.GetLocationSharing200Response
import com.nothomealone.api.models.GetLocationSharing200ResponseTemporarySharesInner
import com.nothomealone.api.models.SetLocationPhoneStateRequest
import com.nothomealone.api.models.UploadLocationPositions200Response
import com.nothomealone.api.models.UploadLocationPositionsRequest
import com.nothomealone.auth.Family
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.onCompletion
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.test.TestScope
import kotlin.time.Clock
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Instant

val START: Instant = Instant.parse("2026-12-16T10:00:00Z")

/** A clock on the test's virtual time, from [START]. */
@OptIn(ExperimentalCoroutinesApi::class)
fun TestScope.virtualClock(): Clock =
    object : Clock {
        override fun now(): Instant = START + testScheduler.currentTime.milliseconds
    }

fun signedInAs(
    role: MemberRole = MemberRole.Parent,
    id: String = "m1",
): SessionState.SignedIn =
    SessionState.SignedIn(
        server = checkNotNull(ServerAddress.fromSaved("home.example")),
        member = SignedInMember(id = id, displayName = "Anna", isAdmin = false, role = role),
        family = Family(name = "Nowak"),
    )

/** A fix [metresNorth] of a point in Warsaw, taken [at]. */
fun fix(
    at: Instant,
    metresNorth: Double = 0.0,
): LocationFix = LocationFix(latitude = 52.2297 + metresNorth / METRES_PER_DEGREE, longitude = 21.0122, accuracyM = 10.0, recordedAt = at)

private const val METRES_PER_DEGREE = 111_195.0

/** The queue in memory, with the DAO's own [LocationQueueDao.add]. */
class FakeLocationQueueDao : LocationQueueDao() {
    val positions = mutableListOf<QueuedPositionEntity>()

    override suspend fun oldest(limit: Int) = positions.sortedWith(compareBy({ it.recordedAt }, { it.id })).take(limit)

    override suspend fun remove(ids: List<String>) {
        positions.removeAll { it.id in ids }
    }

    override suspend fun count() = positions.size

    override suspend fun clear() = positions.clear()

    override suspend fun insert(positions: List<QueuedPositionEntity>) {
        positions.filter { new -> this.positions.none { it.id == new.id } }.forEach { this.positions += it }
    }

    override suspend fun dropOldest(count: Int) {
        positions.removeAll(oldest(count).toSet())
    }
}

/** The server: [upload] answers each upload, or throws as the API would. */
class FakeLocationPhoneApi : LocationPhoneApi {
    val uploads = mutableListOf<UploadLocationPositionsRequest>()
    val phoneStates = mutableListOf<SetLocationPhoneStateRequest.State>()
    var upload: (UploadLocationPositionsRequest) -> UploadLocationPositions200Response = { stored() }
    var phoneState: (SetLocationPhoneStateRequest.State) -> Unit = {}
    var sharing: GetLocationSharing200Response = sharingJson()
    var noticesShown = 0

    /** What the server asks the phone to send for beside sharing, or throws; what it reported is in [sendingPhones]. */
    var sendFor: () -> Set<PrivatePurpose> = { emptySet() }
    val sendingPhones = mutableListOf<Set<PrivatePurpose>>()

    override suspend fun uploadPositions(request: UploadLocationPositionsRequest): UploadLocationPositions200Response {
        uploads += request
        return upload(request)
    }

    override suspend fun setPhoneState(state: SetLocationPhoneStateRequest.State) {
        phoneState(state)
        phoneStates += state
    }

    override suspend fun sharing() = sharing

    override suspend fun markNoticeShown() {
        noticesShown++
    }

    override suspend fun setSendingPhone(canSendFor: Set<PrivatePurpose>): Set<PrivatePurpose> {
        sendingPhones += canSendFor
        return sendFor()
    }
}

fun stored(
    watched: Boolean = false,
    sharing: UploadLocationPositions200Response.Sharing = UploadLocationPositions200Response.Sharing.on,
    sendForOwnReminders: Boolean? = null,
    sendFor: List<String>? = null,
    location: UploadLocationPositions200Response.Location? = null,
) = UploadLocationPositions200Response(
    refused = emptyList(),
    watched = watched,
    sharing = sharing,
    sendForOwnReminders = sendForOwnReminders,
    sendFor = sendFor,
    location = location,
)

fun sharingJson(
    shareWith: List<String> = emptyList(),
    pausedUntil: Instant? = null,
    stopped: Boolean = false,
    decidesOwnLocation: Boolean? = null,
    noticeShown: Boolean = false,
    temporaryShares: List<GetLocationSharing200ResponseTemporarySharesInner> = emptyList(),
    location: GetLocationSharing200Response.Location? = null,
) = GetLocationSharing200Response(
    shareWith = shareWith,
    pausedUntil = pausedUntil,
    stopped = stopped,
    temporaryShares = temporaryShares,
    checkInRecipients = emptyList(),
    noticeShown = noticeShown,
    historyDays = 7,
    decidesOwnLocation = decidesOwnLocation,
    membersWithAccess = emptyList(),
    location = location,
)

/** A source whose fixes the test [deliver]s, to whichever request is collected now. */
class FakeLocationSource(
    override val batches: Boolean = true,
) : LocationSource {
    val requests = mutableListOf<ModeRequest>()
    val active = MutableStateFlow<ModeRequest?>(null)
    val freshFixRequests = mutableListOf<LocationAccuracy>()
    var freshFix: (() -> LocationFix?) = { null }
    private val fixes = MutableSharedFlow<List<LocationFix>>()

    override fun updates(request: ModeRequest): Flow<List<LocationFix>> =
        fixes
            .onStart {
                requests += request
                active.value = request
            }.onCompletion { if (active.value == request) active.value = null }

    override suspend fun freshFix(
        accuracy: LocationAccuracy,
        timeout: Duration,
    ): LocationFix? {
        freshFixRequests += accuracy
        return freshFix()
    }

    suspend fun deliver(vararg batch: LocationFix) = fixes.emit(batch.toList())
}

class FakeMovementDetector : MovementDetector {
    val signals = MutableSharedFlow<MovementSignal>()

    override fun signals(): Flow<MovementSignal> = signals
}

/** The wake-up at a pause's end: [setAt] is when it wakes the app, null with none set. */
class FakePauseEndAlarm : PauseEndAlarm {
    var setAt: Instant? = null

    override fun set(time: Instant) {
        setAt = time
    }

    override fun cancel() {
        setAt = null
    }
}

class RecordingJournal : LocationJournal {
    val events = mutableListOf<JournalEvent>()

    override fun record(event: JournalEvent) {
        events += event
    }

    inline fun <reified T : JournalEvent> of(): List<T> = events.filterIsInstance<T>()
}
