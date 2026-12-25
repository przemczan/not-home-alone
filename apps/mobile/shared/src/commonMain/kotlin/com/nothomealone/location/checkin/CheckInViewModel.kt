package com.nothomealone.location.checkin

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.CheckIn
import com.nothomealone.location.data.CheckInText
import com.nothomealone.location.data.LocationRepository
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.data.isLocationMemberNotAllowed
import com.nothomealone.location.data.isModulePermissionTooLow
import com.nothomealone.location.data.isModuleSwitchedOff
import com.nothomealone.location.phone.LocationAccuracy
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.location.phone.LocationSource
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.time.Duration.Companion.seconds

/**
 * Check in (design 5.1), from the map: one of the five fixed texts, sent with the phone's position to the members
 * picked, the member's own check-in recipients at first, and, while the member may post in the family chat, to it
 * too. Each opening ([onOpen]) starts afresh and asks the phone for a fresh position. Once sent, [CheckInNotice.Sent]
 * says so; a refusal shows in the panel, which stays open so the member can change what was refused.
 */
class CheckInViewModel(
    private val repository: LocationRepository,
    members: MembersRepository,
    session: StateFlow<SessionState>,
    /** The member's permission on Location: only edit checks in. */
    locationPermission: Flow<ModulePermission?>,
    /** The member's permission on Chat, null while it is off or out of their reach. */
    chatPermission: Flow<ModulePermission?>,
    private val source: LocationSource,
) : ViewModel() {
    private val local = MutableStateFlow(LocalState())
    private val noticeChannel = Channel<CheckInNotice>(Channel.BUFFERED)
    private var locating: Job? = null

    /** What the map tells the member once: the check-in went. */
    val notices: Flow<CheckInNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<CheckInUiState> =
        combine(
            combine(repository.sharing, members.members, session, ::Recipients),
            locationPermission,
            chatPermission,
            local,
        ) { recipients, location, chat, local ->
            val candidates = recipients.candidates()
            CheckInUiState(
                canCheckIn = location == ModulePermission.Edit,
                recipients = candidates,
                text = local.text,
                picked = local.picked ?: recipients.preset((candidates as? LoadState.Content)?.data.orEmpty()),
                position = local.position,
                mayPostToChat = chat == ModulePermission.Edit,
                postToChat = local.postToChat,
                sending = local.sending,
                tried = local.tried,
                refusal = local.refusal,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), CheckInUiState())

    /**
     * The check-in opened: as at first, the member's own recipients picked, while the phone finds its position. One still
     * on its way stays as it is, so it isn't sent twice.
     */
    fun onOpen() {
        if (local.value.sending) return
        local.value = LocalState()
        locating?.cancel()
        locating =
            viewModelScope.launch {
                val fix = source.freshFix(LocationAccuracy.High, FIX_TIMEOUT)
                local.update { it.copy(position = if (fix == null) CheckInPosition.NotFound else CheckInPosition.Found(fix)) }
            }
    }

    fun onText(text: CheckInText) = local.update { it.copy(text = text, refusal = null) }

    /** A recipient chip picked or not. */
    fun onRecipient(
        memberId: String,
        picked: Boolean,
    ) {
        val now = uiState.value.picked
        local.update { it.copy(picked = if (picked) (now - memberId) + memberId else now - memberId, refusal = null) }
    }

    fun onPostToChat(post: Boolean) = local.update { it.copy(postToChat = post, refusal = null) }

    /** Send: nothing while nobody is picked, which the panel then asks for, or while the position isn't known. */
    fun onSend() {
        val state = uiState.value
        if (state.sending) return
        local.update { it.copy(tried = true) }
        val fix = (state.position as? CheckInPosition.Found)?.fix ?: return
        if (state.picked.isEmpty()) return
        val checkIn = CheckIn(state.text, state.picked, fix, postToChat = state.sendsToChat)
        local.update { it.copy(sending = true, refusal = null) }
        viewModelScope.launch {
            try {
                repository.sendCheckIn(checkIn)
                local.update { it.copy(sending = false) }
                noticeChannel.send(CheckInNotice.Sent)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                refused(exception)
            }
        }
    }

    /** The refusal shown in the panel; a recipient no longer allowed is no longer picked, so the member picks again. */
    private fun refused(exception: Exception) {
        val refusal = refusalOf(exception)
        // The server names who may not be told; the others stay picked.
        val notAllowed = if (refusal == CheckInRefusal.RecipientNotAllowed) notAllowedIds(exception) else emptySet()
        val picked = uiState.value.picked
        local.update {
            it.copy(sending = false, refusal = refusal, picked = if (notAllowed.isEmpty()) it.picked else picked - notAllowed)
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L

        /** How long the phone may take to find where the member is: a check-in waits for it. */
        val FIX_TIMEOUT = 30.seconds
    }
}

/** Why the server refused a check-in, by its problem type (packages/contracts/src/location/check-ins.ts). */
internal fun refusalOf(exception: Exception): CheckInRefusal =
    when {
        isModuleSwitchedOff(exception) -> CheckInRefusal.ChatOff
        isModulePermissionTooLow(exception) -> CheckInRefusal.ChatNotAllowed
        isLocationMemberNotAllowed(exception) -> CheckInRefusal.RecipientNotAllowed
        else -> CheckInRefusal.Failed
    }

/** The members a refused check-in named as not allowed, the reasons of its problem. */
private fun notAllowedIds(exception: Exception): Set<String> =
    (exception as? ApiProblemException)
        ?.problem
        ?.reasons
        .orEmpty()
        .toSet()

/** What the recipients come from, once each is in. */
private data class Recipients(
    val settings: LoadState<SharingSettings>,
    val members: LoadState<List<Member>>,
    val session: SessionState,
) {
    /**
     * The members a check-in may go to, in the family's order: every other member not removed who can see the map.
     * Loading until the settings, the family and the session are in, failing as the first of them that failed.
     */
    fun candidates(): LoadState<List<Member>> {
        val me = (session as? SessionState.SignedIn)?.member
        return when {
            settings is LoadState.Error -> {
                LoadState.Error(settings.cause)
            }

            members is LoadState.Error -> {
                LoadState.Error(members.cause)
            }

            settings is LoadState.Content && members is LoadState.Content && me != null -> {
                val others =
                    members.data.filter {
                        it.id != me.id && it.state != MemberState.Removed && it.id in settings.data.membersWithAccess
                    }
                LoadState.Content(others, settings.loadedAt, settings.staleError)
            }

            else -> {
                LoadState.Loading
            }
        }
    }

    /** The member's own check-in recipients among [candidates], picked at first. */
    fun preset(candidates: List<Member>): List<String> {
        val chosen = (settings as? LoadState.Content)?.data?.checkInRecipients.orEmpty()
        return chosen.filter { id -> candidates.any { it.id == id } }
    }
}

private data class LocalState(
    val text: CheckInText = CheckInText.Arrived,
    /** The recipients as the member picked them; null keeps their own check-in recipients. */
    val picked: List<String>? = null,
    val position: CheckInPosition = CheckInPosition.Finding,
    val postToChat: Boolean = false,
    val sending: Boolean = false,
    val tried: Boolean = false,
    val refusal: CheckInRefusal? = null,
)

/** Where the phone is, for the check-in. */
sealed interface CheckInPosition {
    /** Asked for, not answered yet. */
    data object Finding : CheckInPosition

    data class Found(
        val fix: LocationFix,
    ) : CheckInPosition

    /** No fix came: location is off, not allowed, or the phone couldn't tell in time. */
    data object NotFound : CheckInPosition
}

/** Why a check-in wasn't sent, as the panel says it. */
enum class CheckInRefusal {
    /** The family chat is switched off. */
    ChatOff,

    /** The member may not post in the family chat. */
    ChatNotAllowed,

    /** Someone picked can no longer see the map. */
    RecipientNotAllowed,

    /** Anything else, the phone offline among them. */
    Failed,
}

/** What the check-in tells the map once. */
sealed interface CheckInNotice {
    /** "Check-in sent": the panel closes. */
    data object Sent : CheckInNotice
}

data class CheckInUiState(
    /** Edit on Location, which a check-in needs: Check in shows only then; null while it isn't known. */
    val canCheckIn: Boolean? = null,
    /** The members a check-in may go to: every other member who can see the map. */
    val recipients: LoadState<List<Member>> = LoadState.Loading,
    val text: CheckInText = CheckInText.Arrived,
    /** The members picked, by id, in the order picked. */
    val picked: List<String> = emptyList(),
    val position: CheckInPosition = CheckInPosition.Finding,
    /** Edit on the family chat: only then is "Also post to the family chat" offered. */
    val mayPostToChat: Boolean = false,
    val postToChat: Boolean = false,
    val sending: Boolean = false,
    /** Send was tapped, after which a check-in to nobody says to pick someone. */
    val tried: Boolean = false,
    val refusal: CheckInRefusal? = null,
) {
    /** Whether it goes to the family chat too: only while the member may post there. */
    val sendsToChat: Boolean get() = mayPostToChat && postToChat

    /** "Pick at least one person." */
    val needsRecipients: Boolean get() = tried && picked.isEmpty()

    /** Whether Send may be tapped: the position is known, and nothing is on its way. */
    val canSend: Boolean get() = position is CheckInPosition.Found && !sending
}
