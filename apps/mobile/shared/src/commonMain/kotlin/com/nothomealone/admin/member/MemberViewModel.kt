package com.nothomealone.admin.member

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.MemberSection
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.AdminRefusal
import com.nothomealone.admin.data.AdminRepository
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.data.toAdminRefusal
import com.nothomealone.admin.memberSections
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.MemberState
import com.nothomealone.profile.CropState
import com.nothomealone.profile.PendingPhoto
import com.nothomealone.profile.ProfileNotice
import com.nothomealone.profile.image.PhotoProcessor
import com.nothomealone.profile.image.PickedPhoto
import com.nothomealone.profile.photoNoticeOf
import com.nothomealone.settings.signinmethods.data.SignInMethodsRefusal
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.settings.signinmethods.data.toSignInMethodsRefusal
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.CropRect
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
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
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * A member's page for the member of [memberId]: the member as the family's list has them, and what [memberSections]
 * lets the viewer act in, each loading only while they may, as the server refuses the rest. What can be undone is made
 * at once, with Undo; the rest asks first.
 *
 * Each guarded write asks for a recent sign-in first through [AdminRepository]; one the viewer didn't confirm leaves
 * everything as it was. [refreshSession] reads the viewer's own session again, once they stopped being an admin.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class MemberViewModel(
    private val memberId: String,
    private val repository: AdminRepository,
    private val session: StateFlow<SessionState>,
    private val refreshSession: suspend () -> Unit,
    private val photoProcessor: PhotoProcessor,
    private val removals: MemberRemovals,
    offlineState: OfflineState,
) : ViewModel() {
    private val viewer: Flow<SignedInMember?> =
        session.map { (it as? SessionState.SignedIn)?.member }.distinctUntilChanged()

    /** The member as the page showed them when they were removed, so it stays as it was while it closes. */
    private val removing = MutableStateFlow<LoadState<AdminMember?>?>(null)

    private val member: Flow<LoadState<AdminMember?>> =
        combine(repository.members, removing) { members, removing ->
            removing ?: members.mapContent { list -> list.firstOrNull { it.id == memberId && it.state != MemberState.Removed } }
        }

    private val sections: Flow<List<MemberSection>> =
        combine(viewer, member) { viewer, member ->
            val loaded = (member as? LoadState.Content)?.data
            if (viewer == null || loaded == null) emptyList() else memberSections(viewer, loaded)
        }.distinctUntilChanged()

    private val permissions = sections.loadedWhile(MemberSection.Permissions) { repository.memberPermissions(memberId) }
    private val ssoLinks = sections.loadedWhile(MemberSection.SignIn) { repository.memberSsoLinks(memberId) }

    private val local = MutableStateFlow(MemberUiState())
    private val noticeChannel = Channel<MemberNotice>(Channel.BUFFERED)
    private val leftChannel = Channel<Unit>(Channel.CONFLATED)

    /** The picked photo being read for the crop screen; cancelled when the viewer cancels or picks another. */
    private var photoLoad: Job? = null

    /** What the page tells the viewer once, as a snackbar. */
    val notices: Flow<MemberNotice> = noticeChannel.receiveAsFlow()

    /** The member was removed: the page goes back to Members, which says so. */
    val left: Flow<Unit> = leftChannel.receiveAsFlow()

    val uiState: StateFlow<MemberUiState> =
        combine(
            combine(viewer, member, ::Pair),
            permissions,
            ssoLinks,
            local,
            offlineState.offline,
        ) { (viewer, member), permissions, ssoLinks, local, offline ->
            local.copy(
                viewer = viewer,
                member = member,
                permissions = permissions,
                ssoLinks = ssoLinks,
                offline = offline != null,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), MemberUiState())

    private val name: String get() =
        uiState.value.loadedMember
            ?.displayName
            .orEmpty()

    /** Pull to refresh, "Try again" and the page coming back to the front: the member, and what the viewer may act in. */
    suspend fun refresh() =
        coroutineScope {
            val sections = uiState.value.sections
            launch { repository.refreshMembers() }
            if (MemberSection.Permissions in sections) launch { repository.refreshMemberPermissions(memberId) }
            if (MemberSection.SignIn in sections) launch { repository.refreshMemberSsoLinks(memberId) }
            Unit
        }

    // Profile

    /** The form opens with the profile as it is. */
    fun onEdit() {
        val state = uiState.value
        val member = state.loadedMember ?: return
        if (MemberSection.Profile !in state.sections) return
        local.update { it.copy(profileForm = MemberProfileForm.of(member)) }
    }

    fun onProfileChanged(change: (MemberProfileForm) -> MemberProfileForm) {
        local.update { state ->
            val form = state.profileForm ?: return@update state
            val changed = change(form)
            // The server's verdict was on the username as it was.
            state.copy(profileForm = changed.copy(usernameTaken = changed.usernameTaken && changed.username == form.username))
        }
    }

    /** The form's cross, Back or a tap outside it: it stays while it saves, to say why it couldn't. */
    fun onEditDismissed() {
        local.update { if (it.profileForm?.saving == true) it else it.copy(profileForm = null) }
    }

    /** The form's wide button: saves what differs, which closes the form; with nothing changed it only closes. */
    fun onSaveProfile() {
        val form = local.value.profileForm ?: return
        val saved = uiState.value.loadedMember ?: return
        if (!form.valid || form.saving) return
        if (!form.differsFrom(saved)) {
            onEditDismissed()
            return
        }
        local.update { it.copy(profileForm = form.copy(saving = true)) }
        viewModelScope.launch {
            try {
                val member = repository.changeMemberProfile(memberId, form.changeFrom(saved))
                local.update { it.copy(profileForm = null) }
                noticeChannel.send(MemberNotice.ProfileSaved(member.displayName))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                val taken = (exception as? ApiProblemException)?.toAdminRefusal() == AdminRefusal.UsernameTaken
                local.update { it.copy(profileForm = it.profileForm?.copy(saving = false, usernameTaken = taken)) }
                if (!taken) failed(exception)
            }
        }
    }

    /** A photo from the camera or the gallery: read for the crop screen, which opens meanwhile. */
    fun onPhotoPicked(photo: PickedPhoto) {
        photoLoad?.cancel()
        local.update { it.copy(crop = CropState.Loading) }
        photoLoad =
            viewModelScope.launch {
                val loaded =
                    try {
                        photoProcessor.load(photo)
                    } catch (cancelled: CancellationException) {
                        photoProcessor.discard(photo)
                        throw cancelled
                    } catch (_: Exception) {
                        photoProcessor.discard(photo)
                        local.update { it.copy(crop = null) }
                        noticeChannel.send(MemberNotice.Photo(ProfileNotice.PhotoUnreadable))
                        return@launch
                    }
                local.update { it.copy(crop = CropState.Ready(loaded)) }
            }
    }

    /** The cross or Back on the crop screen: the photo stays as it was. */
    fun onCropCancelled() {
        photoLoad?.cancel()
        photoLoad = null
        val crop = local.value.crop
        local.update { it.copy(crop = null) }
        if (crop is CropState.Ready) photoProcessor.discard(crop.photo.photo)
    }

    /** "Use this photo" on the crop screen: the cropped photo shows at once and uploads as the member's. */
    fun onCropDone(
        crop: CropRect,
        quarterTurns: Int,
    ) {
        val ready = local.value.crop as? CropState.Ready ?: return
        val photo = ready.photo.photo
        val replacing =
            uiState.value.loadedMember
                ?.avatarUrl
        local.update { it.copy(crop = null) }
        viewModelScope.launch {
            try {
                val jpeg = photoProcessor.cropToAvatar(photo, crop, quarterTurns)
                local.update { it.copy(pendingPhoto = PendingPhoto(jpeg, replacing, uploading = true)) }
                repository.setMemberPhoto(memberId, jpeg)
                local.update { it.copy(pendingPhoto = it.pendingPhoto?.copy(uploading = false)) }
                noticeChannel.send(MemberNotice.Photo(ProfileNotice.PhotoSaved))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                local.update { it.copy(pendingPhoto = null) }
                noticeChannel.send(MemberNotice.Photo(photoNoticeOf(exception)))
            } finally {
                photoProcessor.discard(photo)
            }
        }
    }

    /** The photo goes, and the initials show in the member's colour again. */
    fun onRemovePhoto() {
        local.update { it.copy(pendingPhoto = null) }
        viewModelScope.launch {
            try {
                repository.removeMemberPhoto(memberId)
                noticeChannel.send(MemberNotice.Photo(ProfileNotice.PhotoRemoved))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                failed(exception)
            }
        }
    }

    // Permissions

    /** What the member may do in the module of [moduleKey]. */
    fun onSavePermission(
        moduleKey: String,
        permission: ModulePermission,
    ) {
        val before = uiState.value.permissionOn(moduleKey)?.permission ?: return
        if (permission == before) return
        setPermissions(mapOf(moduleKey to permission), MemberNotice.PermissionSaved(name, moduleKey, before))
    }

    /** Every permission as it is usual for the member's role. */
    fun onUsualPermissions() {
        val state = uiState.value
        val changes = state.changesToUsual
        if (changes.isEmpty()) return
        val before = state.loadedPermissions.filter { it.moduleKey in changes }.associate { it.moduleKey to it.permission }
        setPermissions(changes, MemberNotice.UsualPermissions(before))
    }

    private fun setPermissions(
        changes: Map<String, ModulePermission>,
        notice: MemberNotice,
    ) = work(MemberWork.Permissions, { repository.setMemberPermissions(memberId, changes) }) { noticeChannel.send(notice) }

    // Sign-in

    /** A link the member chooses a new password with, shown once. */
    fun onCreateSetupLink() =
        work(MemberWork.SetupLink, { repository.issueSetupLink(memberId) }) { link ->
            local.update { it.copy(issued = IssuedLinkShown.SetupLink(name, link)) }
        }

    /** The new link's panel closed: the link is forgotten. [sayCopied] is false where Android said so itself. */
    fun onIssuedClosed(sayCopied: Boolean) {
        local.update { it.copy(issued = null) }
        if (sayCopied) noticeChannel.trySend(MemberNotice.LinkCopied)
    }

    /** Choosing a password for the member: the form opens empty. */
    fun onOneTimePassword() {
        local.update { it.copy(oneTimePassword = OneTimePasswordForm()) }
    }

    fun onOneTimePasswordChange(password: String) {
        local.update { state ->
            val form = state.oneTimePassword ?: return@update state
            if (form.submitting) return@update state
            state.copy(oneTimePassword = form.copy(password = password, rejections = emptySet()))
        }
    }

    /** The form's wide button: once the password is set, the form closes and the password is forgotten. */
    fun onOneTimePasswordSubmitted() {
        val form = local.value.oneTimePassword ?: return
        if (form.submitting) return
        if (form.lengthRejection != null) {
            local.update { it.copy(oneTimePassword = form.copy(checked = true)) }
            return
        }
        local.update { it.copy(oneTimePassword = form.copy(checked = true, submitting = true)) }
        viewModelScope.launch {
            try {
                val done = repository.setOneTimePassword(memberId, form.password) is RecentSignInResult.Done
                local.update { it.copy(oneTimePassword = it.oneTimePassword?.copy(submitting = false)?.takeUnless { done }) }
                if (done) noticeChannel.send(MemberNotice.PasswordSet(name))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                val refusal = (exception as? ApiProblemException)?.toSignInMethodsRefusal() as? SignInMethodsRefusal.PasswordRejected
                local.update { state ->
                    val open = state.oneTimePassword ?: return@update state
                    state.copy(oneTimePassword = open.copy(submitting = false, rejections = refusal?.reasons.orEmpty()))
                }
                if (refusal == null) failed(exception)
            }
        }
    }

    /** The form's cross, Back or a tap outside it: the password is forgotten, unless it is being set, which may be refused. */
    fun onOneTimePasswordDismissed() {
        local.update { if (it.oneTimePassword?.submitting == true) it else it.copy(oneTimePassword = null) }
    }

    fun onUnlink(link: SsoLinkItem) = confirm(MemberConfirmation.Unlink(link))

    fun onEndSessions() = confirm(MemberConfirmation.EndSessions)

    // Access

    /** Made an admin, or no longer one; an admin asks before giving up their own rights. */
    fun onToggleAdmin() {
        val member = uiState.value.loadedMember ?: return
        if (uiState.value.isSelf) confirm(MemberConfirmation.StopBeingAdmin) else setAdmin(!member.isAdmin, undoable = true)
    }

    /** The account disabled, or enabled again. */
    fun onToggleDisabled() {
        val member = uiState.value.loadedMember ?: return
        setDisabled(member.state != MemberState.Disabled, undoable = true)
    }

    /** Undo on the snackbar [notice] showed. */
    fun onUndo(notice: MemberNotice) {
        if (!notice.undoable) return
        when (notice) {
            is MemberNotice.PermissionSaved -> setPermissions(mapOf(notice.moduleKey to notice.before), MemberNotice.PermissionsUndone)
            is MemberNotice.UsualPermissions -> setPermissions(notice.before, MemberNotice.PermissionsUndone)
            is MemberNotice.AdminChanged -> setAdmin(!notice.isAdmin, undoable = false)
            is MemberNotice.DisabledChanged -> setDisabled(!notice.disabled, undoable = false)
            else -> Unit
        }
    }

    fun onRemove() = confirm(MemberConfirmation.Remove)

    /** The question's cross, Back or a tap outside it. */
    fun onConfirmationDismissed() {
        local.update { it.copy(confirming = null) }
    }

    /** The question's red button, which waits until the change is made. */
    fun onConfirmed() {
        when (val confirmation = local.value.confirming ?: return) {
            is MemberConfirmation.Unlink -> {
                val link = confirmation.link
                work(MemberWork.Unlink, { repository.unlinkMemberSso(memberId, link.id) }) {
                    noticeChannel.send(MemberNotice.Unlinked(link.providerName))
                }
            }

            MemberConfirmation.EndSessions -> {
                work(MemberWork.EndSessions, { repository.endMemberSessions(memberId) }) {
                    noticeChannel.send(MemberNotice.SessionsEnded(name))
                }
            }

            MemberConfirmation.Remove -> {
                remove()
            }

            MemberConfirmation.StopBeingAdmin -> {
                work(MemberWork.Admin, { repository.setMemberAdmin(memberId, isAdmin = false) }) {
                    // The viewer acts as a Parent from now on: their own page shows what a Parent sees.
                    refreshSession()
                    noticeChannel.send(MemberNotice.StoppedBeingAdmin)
                }
            }
        }
    }

    private fun remove() {
        val removedName = name
        work(MemberWork.Remove, ::removeMember) {
            removals.removed(removedName)
            leftChannel.send(Unit)
        }
    }

    private suspend fun removeMember(): RecentSignInResult<Unit> {
        removing.value = uiState.value.member
        var removed = false
        try {
            return repository.removeMember(memberId).also { removed = it is RecentSignInResult.Done }
        } finally {
            if (!removed) removing.value = null
        }
    }

    private fun setAdmin(
        isAdmin: Boolean,
        undoable: Boolean,
    ) = work(MemberWork.Admin, { repository.setMemberAdmin(memberId, isAdmin) }) { member ->
        noticeChannel.send(MemberNotice.AdminChanged(member.displayName, isAdmin, undoable))
    }

    private fun setDisabled(
        disabled: Boolean,
        undoable: Boolean,
    ) = work(MemberWork.Disabled, { repository.setMemberDisabled(memberId, disabled) }) { member ->
        noticeChannel.send(MemberNotice.DisabledChanged(member.displayName, disabled, undoable))
    }

    private fun confirm(confirmation: MemberConfirmation) {
        local.update { it.copy(confirming = confirmation) }
    }

    /**
     * Runs [write] as [kind], unless one of its kind is on its way already, and then [onDone]; a failure says why. The
     * question that asked about it stays until it ended.
     */
    private fun <T> work(
        kind: MemberWork,
        write: suspend () -> RecentSignInResult<T>,
        onDone: suspend (T) -> Unit,
    ) {
        if (kind in local.value.working) return
        local.update { it.copy(working = it.working + kind) }
        viewModelScope.launch {
            try {
                val result = write()
                if (result is RecentSignInResult.Done) onDone(result.value)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                failed(exception)
            } finally {
                local.update { state ->
                    state.copy(working = state.working - kind, confirming = state.confirming?.takeUnless { it.work == kind })
                }
            }
        }
    }

    /** Says why [exception] refused the change; a member gone meanwhile loads the list again, so the page says so. */
    private suspend fun failed(exception: Exception) {
        val refusal = (exception as? ApiProblemException)?.toAdminRefusal()
        val notice =
            when (refusal) {
                AdminRefusal.Forbidden -> MemberNotice.Refused(MemberRefusal.Forbidden)
                AdminRefusal.NotFound -> MemberNotice.Refused(MemberRefusal.NotFound)
                AdminRefusal.LastAdmin -> MemberNotice.Refused(MemberRefusal.LastAdmin)
                AdminRefusal.ModuleNotFound -> MemberNotice.Refused(MemberRefusal.ModuleNotFound)
                AdminRefusal.LastSignInMethod -> MemberNotice.Refused(MemberRefusal.OnlySignInMethod(name))
                else -> MemberNotice.Failed(exception)
            }
        noticeChannel.send(notice)
        if (refusal == AdminRefusal.NotFound) refreshMembersQuietly()
    }

    private suspend fun refreshMembersQuietly() {
        try {
            repository.refreshMembers()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // The page shows why it couldn't load.
        }
    }

    /** [load]'s states while the viewer may act in [section], as the server refuses it to anyone else. */
    private fun <T> Flow<List<MemberSection>>.loadedWhile(
        section: MemberSection,
        load: () -> Flow<LoadState<T>>,
    ): Flow<LoadState<T>> =
        map { section in it }
            .distinctUntilChanged()
            .flatMapLatest { offered -> if (offered) load() else flowOf(LoadState.Loading) }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}
