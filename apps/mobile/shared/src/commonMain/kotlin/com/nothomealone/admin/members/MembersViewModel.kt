package com.nothomealone.admin.members

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.AddMemberChoices
import com.nothomealone.admin.FamilyRow
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.addMemberChoices
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.AdminRefusal
import com.nothomealone.admin.data.AdminRepository
import com.nothomealone.admin.data.Invitation
import com.nothomealone.admin.data.InvitationEmail
import com.nothomealone.admin.data.NewInvitation
import com.nothomealone.admin.data.NewMember
import com.nothomealone.admin.data.toAdminRefusal
import com.nothomealone.admin.familyRows
import com.nothomealone.admin.mayInvite
import com.nothomealone.admin.member.MemberRemovals
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.MemberState
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Members: the family's members, and for an admin the open invitations, which load again on pull to refresh and
 * each time the screen comes back to the front, as neither has live events. A member is added with what
 * [addMemberChoices] offers the viewer; the link made shows once. A member's page says here once it removed them.
 *
 * Each write asks for a recent sign-in first; one the member didn't confirm leaves everything as it was.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class MembersViewModel(
    private val repository: AdminRepository,
    private val session: StateFlow<SessionState>,
    familyLanguage: Flow<String?>,
    removals: MemberRemovals,
    offlineState: OfflineState,
    /** The shell's Profile, which the viewer's own row pushes; null when the shell has none. */
    val profileRoute: Any? = null,
) : ViewModel() {
    private val signedIn: Flow<SessionState.SignedIn?> = session.map { it as? SessionState.SignedIn }

    private val invitations: Flow<LoadState<List<Invitation>>?> =
        signedIn
            .map { it != null && mayInvite(it.member) }
            .distinctUntilChanged()
            .flatMapLatest { admin -> if (admin) repository.invitations else flowOf(null) }

    private val local = MutableStateFlow(LocalState())
    private val noticeChannel = Channel<MembersNotice>(Channel.BUFFERED)

    /**
     * What the screen tells the member once, as a snackbar. A removal is taken only while the screen collects this, as
     * Members can be open twice, in More and over Settings, and the one shown is to say it.
     */
    val notices: Flow<MembersNotice> = merge(noticeChannel.receiveAsFlow(), removals.removed.map(MembersNotice::Removed))

    val uiState: StateFlow<MembersUiState> =
        combine(
            signedIn,
            repository.members,
            invitations,
            familyLanguage,
            combine(local, offlineState.offline, ::Pair),
        ) { signedIn, members, invitations, language, (local, offline) ->
            val viewer = signedIn?.member
            MembersUiState(
                viewerId = viewer?.id,
                addChoices = viewer?.let(::addMemberChoices) ?: AddMemberChoices.none,
                mayOpenFamily = viewer != null && FamilyRow.Family in familyRows(viewer),
                familyName = signedIn?.family?.name,
                members = members.withoutRemoved(),
                invitations = invitations,
                familyLanguage = language,
                addForm = local.addForm,
                issued = local.issued,
                confirmingRevoke = local.confirmingRevoke,
                sending = local.sending,
                offline = offline != null,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), MembersUiState())

    /** Pull to refresh, "Try again" and the screen coming back to the front: the members, and an admin's invitations. */
    suspend fun refresh() =
        coroutineScope {
            val viewer = (session.value as? SessionState.SignedIn)?.member
            // Side by side: "Try again" leaves the dock, and ends its own scope, as the members start to load.
            launch { repository.refreshMembers() }
            if (viewer != null && mayInvite(viewer)) launch { repository.refreshInvitations() }
            Unit
        }

    /** A tap on the invitations that couldn't be loaded. */
    suspend fun refreshInvitations() = repository.refreshInvitations()

    /** The plus: a link to join with, for a viewer who may make one. */
    fun onAddMember() = openForm { choices -> if (choices.invite) AddWay.Invite else AddWay.Create }

    /** Someone's [name] typed in the dock: an account for them. */
    fun onAddNamed(name: String) = openForm(name) { AddWay.Create }

    private fun openForm(
        name: String = "",
        way: (AddMemberChoices) -> AddWay,
    ) {
        val choices = uiState.value.addChoices
        if (!choices.any || local.value.addForm != null) return
        val form = AddMemberForm(choices = choices, way = way(choices), createRole = choices.createRoles.first())
        local.update { it.copy(addForm = form.withDisplayName(name)) }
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
                        usernameTaken = changed.usernameTaken.takeIf { changed.username == form.username },
                        emailRefused = changed.emailRefused && changed.email == form.email,
                    ),
            )
        }
    }

    /** The form's cross, Back or a tap outside it: it stays while it is submitted, to say why the server refused. */
    fun onAddDismissed() {
        local.update { if (it.addForm?.submitting == true) it else it.copy(addForm = null) }
    }

    /** The form's wide button. */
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
                        AdminRefusal.UsernameTaken -> form.copy(usernameTaken = UsernameError.Taken(suggestionFor(member.username)))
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

    private fun suggestionFor(username: String): String = freeUsername(username, known = uiState.value.family.map { it.username })

    /** The form as it was, ready to submit again. */
    private fun failed(form: AddMemberForm) {
        local.update { it.copy(addForm = form.copy(submitting = false)) }
    }

    /** The link's panel closed: the link is forgotten. [sayCopied] tells that it was copied. */
    fun onIssuedClosed(sayCopied: Boolean) {
        local.update { it.copy(issued = null) }
        if (sayCopied) viewModelScope.launch { noticeChannel.send(MembersNotice.LinkCopied) }
    }

    /** "Send again": emails the invitation with a new link. Sent, a snackbar says so; else the new link shows. */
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

    /** "Take the invitation back": asks first. */
    fun onRevoke(invitation: Invitation) {
        local.update { it.copy(confirmingRevoke = invitation) }
    }

    /** The question's cross, Back or a tap outside it. */
    fun onRevokeDismissed() {
        local.update { it.copy(confirmingRevoke = null) }
    }

    /** The question's red button. */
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
                    // Used, taken back or expired meanwhile: it leaves the list.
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
    val addForm: AddMemberForm? = null,
    val issued: IssuedLinkShown? = null,
    val confirmingRevoke: Invitation? = null,
    val sending: Set<String> = emptySet(),
)

/** A removed member stays under their name on what they made, but isn't one of the family any more. */
private fun LoadState<List<AdminMember>>.withoutRemoved(): LoadState<List<AdminMember>> =
    if (this is LoadState.Content) copy(data = data.filterNot { it.state == MemberState.Removed }) else this
