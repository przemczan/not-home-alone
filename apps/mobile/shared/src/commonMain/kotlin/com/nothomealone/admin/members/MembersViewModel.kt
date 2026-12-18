package com.nothomealone.admin.members

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.AddMemberChoices
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.addMemberChoices
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.AdminRefusal
import com.nothomealone.admin.data.AdminRepository
import com.nothomealone.admin.data.INVITATION_LIFETIMES_IN_DAYS
import com.nothomealone.admin.data.Invitation
import com.nothomealone.admin.data.InvitationEmail
import com.nothomealone.admin.data.NewInvitation
import com.nothomealone.admin.data.NewMember
import com.nothomealone.admin.data.toAdminRefusal
import com.nothomealone.admin.mayInvite
import com.nothomealone.admin.member.MemberRemovals
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.MemberState
import com.nothomealone.shell.confirm.RecentSignInResult
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Members (designs 14.1–14.3, 14.9–14.11 and 14.15): the family's members, and for an admin the open
 * invitations, which load again on pull to refresh and each time the screen comes back to the front, as
 * neither has live events. "Add member" opens 14.2 with what [addMemberChoices] offers the viewer; the link
 * made shows once on 14.9. A row opens the member's page (14.4), which says here once it removed the member.
 *
 * Each write asks for a recent sign-in first (13.6); one the member didn't confirm leaves everything as it was.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class MembersViewModel(
    private val repository: AdminRepository,
    private val session: StateFlow<SessionState>,
    familyLanguage: Flow<String?>,
    removals: MemberRemovals,
) : ViewModel() {
    private val viewer: Flow<SignedInMember?> =
        session.map { (it as? SessionState.SignedIn)?.member }.distinctUntilChanged()

    private val invitations: Flow<LoadState<List<Invitation>>?> =
        viewer
            .map { it != null && mayInvite(it) }
            .distinctUntilChanged()
            .flatMapLatest { admin -> if (admin) repository.invitations else flowOf(null) }

    private val local = MutableStateFlow(LocalState())
    private val noticeChannel = Channel<MembersNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<MembersNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<MembersUiState> =
        combine(viewer, repository.members, invitations, familyLanguage, local) { viewer, members, invitations, language, local ->
            MembersUiState(
                viewerId = viewer?.id,
                mayInvite = viewer != null && mayInvite(viewer),
                addChoices = viewer?.let(::addMemberChoices) ?: AddMemberChoices.none,
                members = members.withoutRemoved(),
                invitations = invitations,
                tab = local.tab,
                familyLanguage = language,
                addForm = local.addForm,
                issued = local.issued,
                confirmingRevoke = local.confirmingRevoke,
                sending = local.sending,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), MembersUiState())

    init {
        viewModelScope.launch { removals.removed.collect { noticeChannel.send(MembersNotice.Removed(it)) } }
    }

    /** Pull to refresh, "Try again" and the screen coming back to the front: the members, and an admin's invitations. */
    suspend fun refresh() {
        repository.refreshMembers()
        val viewer = (session.value as? SessionState.SignedIn)?.member
        if (viewer != null && mayInvite(viewer)) repository.refreshInvitations()
    }

    /** "Try again" on the invitations. */
    suspend fun refreshInvitations() = repository.refreshInvitations()

    fun onTabChosen(tab: MembersTab) {
        local.update { it.copy(tab = tab) }
    }

    /** "Add member", or "Invite with a link" with [way] Invite: 14.2 opens on that way when the viewer has it. */
    fun onAddMember(way: AddWay? = null) {
        val state = uiState.value
        val choices = state.addChoices
        if (!choices.any || local.value.addForm != null) return
        val opening =
            when {
                way == AddWay.Invite && choices.invite -> AddWay.Invite
                way == AddWay.Create && choices.createRoles.isNotEmpty() -> AddWay.Create
                choices.invite -> AddWay.Invite
                else -> AddWay.Create
            }
        local.update {
            it.copy(addForm = AddMemberForm(choices = choices, way = opening, createRole = choices.createRoles.first()))
        }
    }

    fun onAddFormChanged(change: (AddMemberForm) -> AddMemberForm) {
        local.update { state ->
            val form = state.addForm ?: return@update state
            if (form.submitting) return@update state
            val changed = change(form)
            state.copy(
                addForm =
                    changed.copy(
                        // The server's verdict was on the value as it was.
                        usernameTaken = changed.usernameTaken && changed.username == form.username,
                        emailRefused = changed.emailRefused && changed.email == form.email,
                    ),
            )
        }
    }

    /** The sheet closed by Cancel, Back, a swipe or a tap outside it. */
    fun onAddDismissed() {
        local.update { it.copy(addForm = null) }
    }

    /** "Create invitation" or "Add member" at the foot of the sheet. */
    fun onAddSubmitted() {
        val form = local.value.addForm ?: return
        if (form.submitting) return
        val checked = form.copy(checked = true, error = null)
        if (!checked.valid) {
            local.update { it.copy(addForm = checked) }
            return
        }
        local.update { it.copy(addForm = checked.copy(submitting = true)) }
        viewModelScope.launch {
            when (form.way) {
                AddWay.Invite -> invite(checked)
                AddWay.Create -> create(checked)
            }
        }
    }

    private suspend fun invite(form: AddMemberForm) {
        val invitation =
            NewInvitation(
                role = form.inviteRole,
                lifetimeInDays = form.lifetimeInDays,
                email = form.trimmedEmail.ifEmpty { null },
                language = form.language,
            )
        val result =
            try {
                repository.createInvitation(invitation)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                val refusal = (exception as? ApiProblemException)?.toAdminRefusal()
                failed(
                    when (refusal) {
                        AdminRefusal.Invalid -> form.copy(emailRefused = true)
                        AdminRefusal.Forbidden -> form.copy(error = AddMemberError.InviteForbidden)
                        else -> form.copy(error = AddMemberError.Failed(exception))
                    },
                )
                return
            }
        when (result) {
            is RecentSignInResult.Done -> {
                local.update { it.copy(addForm = null, issued = IssuedLinkShown.Invitation(result.value)) }
            }

            RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {
                failed(form)
            }
        }
    }

    private suspend fun create(form: AddMemberForm) {
        val member = NewMember(displayName = form.displayName.trim(), username = form.username.trim(), role = form.createRole)
        val result =
            try {
                repository.addMember(member)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                val refusal = (exception as? ApiProblemException)?.toAdminRefusal()
                failed(
                    when (refusal) {
                        AdminRefusal.UsernameTaken -> form.copy(usernameTaken = true)
                        AdminRefusal.Forbidden -> form.copy(error = AddMemberError.AddForbidden)
                        else -> form.copy(error = AddMemberError.Failed(exception))
                    },
                )
                return
            }
        when (result) {
            is RecentSignInResult.Done -> {
                val added = result.value
                local.update {
                    it.copy(addForm = null, issued = IssuedLinkShown.SetupLink(added.member.displayName, added.setupLink))
                }
            }

            RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {
                failed(form)
            }
        }
    }

    /** The sheet as it was, ready to submit again, unless it was closed meanwhile. */
    private fun failed(form: AddMemberForm) {
        local.update { state -> if (state.addForm == null) state else state.copy(addForm = form.copy(submitting = false)) }
    }

    /** "Done" on 14.9, once the sheet is off screen: the link is forgotten. */
    fun onIssuedDone() {
        local.update { it.copy(issued = null) }
    }

    /** "Send again": emails the invitation with a new link. Sent, a snackbar says so; else the new link shows (14.9). */
    fun onSendAgain(invitation: Invitation) {
        if (invitation.email == null || invitation.id in local.value.sending) return
        local.update { it.copy(sending = it.sending + invitation.id) }
        viewModelScope.launch {
            try {
                when (val result = repository.sendInvitationEmail(invitation.id)) {
                    is RecentSignInResult.Done -> {
                        val issued = result.value
                        if (issued.email == InvitationEmail.Sent) {
                            noticeChannel.send(MembersNotice.Sent(issued.invitation.email ?: invitation.email))
                        } else {
                            local.update { it.copy(issued = IssuedLinkShown.Invitation(issued, resent = true)) }
                        }
                    }

                    RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {}
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                val notice =
                    when ((exception as? ApiProblemException)?.toAdminRefusal()) {
                        AdminRefusal.EmailNotSet -> MembersNotice.EmailNotSet
                        AdminRefusal.InvitationHasNoEmail -> MembersNotice.NoEmail
                        AdminRefusal.NotFound -> MembersNotice.InvitationGone
                        else -> MembersNotice.Failed(exception)
                    }
                if (notice == MembersNotice.InvitationGone) refreshQuietly()
                noticeChannel.send(notice)
            } finally {
                local.update { it.copy(sending = it.sending - invitation.id) }
            }
        }
    }

    /** "Revoke": the dialog asks first. */
    fun onRevoke(invitation: Invitation) {
        local.update { it.copy(confirmingRevoke = invitation) }
    }

    /** The dialog's Cancel, Back or a tap outside it. */
    fun onRevokeDismissed() {
        local.update { it.copy(confirmingRevoke = null) }
    }

    /** "Revoke invitation". */
    fun onRevokeConfirmed() {
        val invitation = local.value.confirmingRevoke ?: return
        local.update { it.copy(confirmingRevoke = null) }
        viewModelScope.launch {
            try {
                when (repository.revokeInvitation(invitation.id)) {
                    is RecentSignInResult.Done -> {
                        noticeChannel.send(MembersNotice.Revoked)
                    }

                    RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {}
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                if ((exception as? ApiProblemException)?.toAdminRefusal() == AdminRefusal.NotFound) {
                    // Used, revoked or expired meanwhile: it leaves the list.
                    refreshQuietly()
                    noticeChannel.send(MembersNotice.InvitationGone)
                } else {
                    noticeChannel.send(MembersNotice.Failed(exception))
                }
            }
        }
    }

    private suspend fun refreshQuietly() {
        try {
            repository.refreshInvitations()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // The list shows why it couldn't load.
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

private data class LocalState(
    val tab: MembersTab = MembersTab.Members,
    val addForm: AddMemberForm? = null,
    val issued: IssuedLinkShown? = null,
    val confirmingRevoke: Invitation? = null,
    val sending: Set<String> = emptySet(),
)

/** A removed member stays under their name on what they made, but isn't one of the family any more. */
private fun LoadState<List<AdminMember>>.withoutRemoved(): LoadState<List<AdminMember>> =
    if (this is LoadState.Content) copy(data = data.filterNot { it.state == MemberState.Removed }) else this

/** Members and Invitations, the radio chips an admin sees. */
enum class MembersTab { Members, Invitations }

data class MembersUiState(
    val viewerId: String? = null,
    /** The chips and the invitations, an admin's only. */
    val mayInvite: Boolean = false,
    val addChoices: AddMemberChoices = AddMemberChoices.none,
    val members: LoadState<List<AdminMember>> = LoadState.Loading,
    /** Null for anyone but an admin. */
    val invitations: LoadState<List<Invitation>>? = null,
    val tab: MembersTab = MembersTab.Members,
    /** The family's language, which an invitation's email is in unless another is chosen; null while unknown. */
    val familyLanguage: String? = null,
    /** 14.2, while open. */
    val addForm: AddMemberForm? = null,
    /** 14.9, while open. */
    val issued: IssuedLinkShown? = null,
    /** "Revoke this invitation?" is asked. */
    val confirmingRevoke: Invitation? = null,
    /** The invitations being sent again. */
    val sending: Set<String> = emptySet(),
) {
    /** The tab shown: Invitations only to an admin. */
    val shownTab: MembersTab get() = if (mayInvite) tab else MembersTab.Members

    /** 14.15: the viewer is the family's only member. */
    val onlyYou: Boolean
        get() {
            val members = (members as? LoadState.Content)?.data ?: return false
            return members.size == 1 && members.single().id == viewerId
        }

    /** The open invitations, for the chip's count; null until loaded. */
    val openInvitations: Int?
        get() = (invitations as? LoadState.Content)?.data?.size

    /** The chips and the FAB wait until the list loads. */
    val loaded: Boolean get() = members is LoadState.Content

    val showsChips: Boolean get() = mayInvite && loaded

    /** The FAB, unless an empty state offers the same action (14.10, 14.15). */
    val showsFab: Boolean
        get() =
            addChoices.any && loaded &&
                when (shownTab) {
                    MembersTab.Members -> !onlyYou
                    MembersTab.Invitations -> (openInvitations ?: 0) > 0
                }
}

/** The two ways to join (design 14.2). */
enum class AddWay { Invite, Create }

/** What 14.2 holds: the way chosen, both ways' fields, and what the server said of them. */
data class AddMemberForm(
    val choices: AddMemberChoices,
    val way: AddWay,
    val inviteRole: MemberRole = MemberRole.Child,
    val lifetimeInDays: Int = INVITATION_LIFETIMES_IN_DAYS[1],
    val email: String = "",
    /** `en` or `pl`; null for the family's. */
    val language: String? = null,
    val displayName: String = "",
    val username: String = "",
    val createRole: MemberRole = MemberRole.Child,
    /** Submitted once, so the fields' own errors show. */
    val checked: Boolean = false,
    val submitting: Boolean = false,
    /** `username-taken` for the username as it is. */
    val usernameTaken: Boolean = false,
    /** `validation-failed` for the email as it is. */
    val emailRefused: Boolean = false,
    /** Why the server refused, for the form as a whole. */
    val error: AddMemberError? = null,
) {
    val trimmedEmail: String get() = email.trim().lowercase()

    val emailValid: Boolean get() = trimmedEmail.isEmpty() || EMAIL_PATTERN.matches(trimmedEmail)

    val displayNameValid: Boolean get() = displayName.trim().length in 1..DISPLAY_NAME_MAX_LENGTH

    val usernameValid: Boolean
        get() = username.trim().length in USERNAME_MIN_LENGTH..USERNAME_MAX_LENGTH && USERNAME_PATTERN.matches(username.trim())

    val emailError: Boolean get() = (checked && !emailValid) || emailRefused

    val displayNameError: Boolean get() = checked && !displayNameValid

    val usernameError: UsernameError?
        get() =
            when {
                checked && !usernameValid -> UsernameError.Invalid
                usernameTaken -> UsernameError.Taken
                else -> null
            }

    val valid: Boolean
        get() =
            when (way) {
                AddWay.Invite -> emailValid
                AddWay.Create -> displayNameValid && usernameValid
            }

    companion object {
        /** The contracts' limits (packages/contracts/src/accounts.ts). */
        const val DISPLAY_NAME_MAX_LENGTH = 60
        const val USERNAME_MIN_LENGTH = 3
        const val USERNAME_MAX_LENGTH = 32
        private val USERNAME_PATTERN = Regex("^[A-Za-z0-9._-]+$")
        private val EMAIL_PATTERN = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")
    }
}

enum class UsernameError { Invalid, Taken }

/** Why the server refused 14.2, said over its buttons. */
sealed interface AddMemberError {
    /** "Only an admin can invite." */
    data object InviteForbidden : AddMemberError

    /** "You can't add this member." */
    data object AddForbidden : AddMemberError

    data class Failed(
        val cause: Exception,
    ) : AddMemberError
}

/** A snackbar on Members. */
sealed interface MembersNotice {
    /** "Sent to {{email}}.", after Send again. */
    data class Sent(
        val email: String,
    ) : MembersNotice

    /** Send again with no mail server set up. */
    data object EmailNotSet : MembersNotice

    /** Send again on an invitation without an email. */
    data object NoEmail : MembersNotice

    /** The invitation was already used, revoked or expired: it leaves the list. */
    data object InvitationGone : MembersNotice

    data object Revoked : MembersNotice

    /** "Removed {{name}} from the family.", once the member's page removed them (design 14.13). */
    data class Removed(
        val name: String,
    ) : MembersNotice

    /** The server refused otherwise, or couldn't be reached. */
    data class Failed(
        val cause: Exception,
    ) : MembersNotice
}
