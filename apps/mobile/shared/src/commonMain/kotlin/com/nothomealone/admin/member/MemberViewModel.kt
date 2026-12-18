package com.nothomealone.admin.member

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.admin.IssuedLinkShown
import com.nothomealone.admin.MemberTab
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.AdminRefusal
import com.nothomealone.admin.data.AdminRepository
import com.nothomealone.admin.data.MemberPermission
import com.nothomealone.admin.data.MemberProfile
import com.nothomealone.admin.data.MemberProfileChange
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.admin.data.toAdminRefusal
import com.nothomealone.admin.memberTabs
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.FieldChange
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.mapContent
import com.nothomealone.members.MemberState
import com.nothomealone.profile.Birthday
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
import com.nothomealone.ui.components.CropRect
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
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
 * A member's page (designs 14.4–14.6, 14.12 and 14.13) for the member of [memberId]: the member as the family's
 * list has them, and the tabs [memberTabs] gives the viewer, each loading only while the viewer has it, as the
 * server refuses the others. Profile and Permissions keep their changes until saved; the rest is made at once.
 *
 * Each guarded write asks for a recent sign-in first (13.6) through [AdminRepository]; one the member didn't
 * confirm leaves everything as it was. [refreshSession] reads the viewer's own session again, once they stopped
 * being an admin.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class MemberViewModel(
    private val memberId: String,
    private val repository: AdminRepository,
    private val session: StateFlow<SessionState>,
    private val refreshSession: suspend () -> Unit,
    private val photoProcessor: PhotoProcessor,
    private val removals: MemberRemovals,
) : ViewModel() {
    private val viewer: Flow<SignedInMember?> =
        session.map { (it as? SessionState.SignedIn)?.member }.distinctUntilChanged()

    private val member: Flow<LoadState<AdminMember?>> =
        repository.members.map { members ->
            members.mapContent { list -> list.firstOrNull { it.id == memberId && it.state != MemberState.Removed } }
        }

    private val tabs: Flow<List<MemberTab>> =
        combine(viewer, member) { viewer, member ->
            val loaded = (member as? LoadState.Content)?.data
            if (viewer == null || loaded == null) emptyList() else memberTabs(viewer, loaded)
        }.distinctUntilChanged()

    private val tabData: Flow<TabData> =
        combine(
            tabs.loadedWhile(MemberTab.Profile) { repository.memberProfile(memberId) },
            tabs.loadedWhile(MemberTab.Permissions) { repository.memberPermissions(memberId) },
            tabs.loadedWhile(MemberTab.SignIn) { repository.memberSsoLinks(memberId) },
        ) { profile, permissions, ssoLinks -> TabData(profile, permissions, ssoLinks) }

    private val local = MutableStateFlow(MemberUiState())
    private val noticeChannel = Channel<MemberNotice>(Channel.BUFFERED)
    private val leftChannel = Channel<Unit>(Channel.CONFLATED)

    /** The picked photo being read for the crop screen; cancelled when the member cancels or picks another. */
    private var photoLoad: Job? = null

    /** What the page tells the member once, as a snackbar. */
    val notices: Flow<MemberNotice> = noticeChannel.receiveAsFlow()

    /** The member was removed: the page goes back to Members, which says so. */
    val left: Flow<Unit> = leftChannel.receiveAsFlow()

    val uiState: StateFlow<MemberUiState> =
        combine(viewer, member, tabData, local, session) { viewer, member, data, local, session ->
            local.copy(
                viewer = viewer,
                member = member,
                profile = data.profile,
                permissions = data.permissions,
                ssoLinks = data.ssoLinks,
                serverOrigin = (session as? SessionState.SignedIn)?.server?.origin,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), MemberUiState())

    private val name: String get() =
        uiState.value.loadedMember
            ?.displayName
            .orEmpty()

    /** Pull to refresh and "Try again": the member, and the tab shown. */
    suspend fun refresh() {
        repository.refreshMembers()
        when (uiState.value.shownTab) {
            MemberTab.Profile -> repository.refreshMemberProfile(memberId)
            MemberTab.Permissions -> repository.refreshMemberPermissions(memberId)
            MemberTab.SignIn -> repository.refreshMemberSsoLinks(memberId)
            MemberTab.Access, null -> Unit
        }
    }

    fun onTabChosen(tab: MemberTab) {
        local.update { it.copy(chosenTab = tab) }
    }

    /** "Discard" in the dialog Back with changes not saved asks: every tab's changes go. */
    fun onDiscard() {
        local.update { it.copy(profileForm = null, permissionDraft = emptyMap()) }
    }

    // Profile (design 14.4)

    fun onProfileChanged(change: (MemberProfileForm) -> MemberProfileForm) {
        local.update { state ->
            val saved =
                state.profileForm ?: uiState.value.loadedProfile
                    ?.member
                    ?.let(MemberProfileForm::of) ?: return@update state
            if (saved.saving) return@update state
            val changed = change(saved)
            // The server's verdict was on the username as it was.
            state.copy(profileForm = changed.copy(usernameTaken = changed.usernameTaken && changed.username == saved.username))
        }
    }

    fun onDisplayNameChange(displayName: String) = onProfileChanged { it.copy(displayName = displayName) }

    fun onUsernameChange(username: String) = onProfileChanged { it.copy(username = username) }

    fun onColourChange(colour: String) = onProfileChanged { it.copy(colour = colour) }

    /** Null removes it. */
    fun onBirthdayChange(birthday: Birthday?) = onProfileChanged { it.copy(birthday = birthday) }

    /** "Save changes": what differs from the saved profile, at once. */
    fun onSaveProfile() {
        val state = uiState.value
        if (!state.canSaveProfile) return
        val form = state.profileForm ?: return
        val saved = state.loadedProfile?.member ?: return
        local.update { it.copy(profileForm = form.copy(saving = true)) }
        viewModelScope.launch {
            try {
                repository.changeMemberProfile(memberId, form.changeFrom(saved))
                local.update { it.copy(profileForm = null) }
                noticeChannel.send(MemberNotice.ProfileSaved)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                val refusal = (exception as? ApiProblemException)?.toAdminRefusal()
                local.update {
                    it.copy(
                        profileForm =
                            it.profileForm?.copy(
                                saving = false,
                                usernameTaken =
                                    refusal == AdminRefusal.UsernameTaken,
                            ),
                    )
                }
                if (refusal != AdminRefusal.UsernameTaken) failed(exception)
            }
        }
    }

    /** A photo from the camera or the gallery: read for the crop screen (design 4.3), which opens meanwhile. */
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

    /** "Cancel" or Back on the crop screen: the photo stays as it was. */
    fun onCropCancelled() {
        photoLoad?.cancel()
        photoLoad = null
        val crop = local.value.crop
        local.update { it.copy(crop = null) }
        if (crop is CropState.Ready) photoProcessor.discard(crop.photo.photo)
    }

    /** "Done" on the crop screen: the cropped photo shows at once and uploads as the member's. */
    fun onCropDone(
        crop: CropRect,
        quarterTurns: Int,
    ) {
        val ready = local.value.crop as? CropState.Ready ?: return
        val photo = ready.photo.photo
        val replacing =
            uiState.value.loadedProfile
                ?.member
                ?.avatarUrl
        local.update { it.copy(crop = null) }
        viewModelScope.launch {
            try {
                val jpeg = photoProcessor.cropToAvatar(photo, crop, quarterTurns)
                local.update { it.copy(pendingPhoto = PendingPhoto(jpeg, replacing, uploading = true)) }
                repository.setMemberPhoto(memberId, jpeg)
                local.update { it.copy(pendingPhoto = it.pendingPhoto?.copy(uploading = false)) }
                noticeChannel.send(MemberNotice.ProfileSaved)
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

    /** "Remove photo": at once, and the initials show in the member's colour again. */
    fun onRemovePhoto() {
        local.update { it.copy(pendingPhoto = null) }
        viewModelScope.launch {
            try {
                repository.removeMemberPhoto(memberId)
                noticeChannel.send(MemberNotice.ProfileSaved)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                failed(exception)
            }
        }
    }

    // Permissions (design 14.5)

    /** Edit, View or None for the module of [moduleKey]; picking what is saved drops the change. */
    fun onPermissionPicked(
        moduleKey: String,
        permission: ModulePermission,
    ) {
        val saved = (uiState.value.permissions as? LoadState.Content)?.data?.firstOrNull { it.moduleKey == moduleKey } ?: return
        local.update { state ->
            if (state.savingPermissions) return@update state
            val draft =
                if (permission ==
                    saved.permission
                ) {
                    state.permissionDraft - moduleKey
                } else {
                    state.permissionDraft + (moduleKey to permission)
                }
            state.copy(permissionDraft = draft)
        }
    }

    /** "Reset to default": the role's default, saved with the others. */
    fun onPermissionReset(moduleKey: String) {
        val row = uiState.value.permissionRows.firstOrNull { it.moduleKey == moduleKey } ?: return
        onPermissionPicked(moduleKey, row.roleDefault)
    }

    /** "Save permissions": every change still counting at once; once saved, every pick goes, as on the web. */
    fun onSavePermissions() {
        val changes = uiState.value.permissionChanges
        if (local.value.savingPermissions || changes.isEmpty()) return
        local.update { it.copy(savingPermissions = true) }
        viewModelScope.launch {
            try {
                when (repository.setMemberPermissions(memberId, changes)) {
                    is RecentSignInResult.Done -> {
                        // Picks wait while saving, so what is left counts no more, such as a module switched off.
                        local.update { it.copy(permissionDraft = emptyMap()) }
                        noticeChannel.send(MemberNotice.PermissionsSaved)
                    }

                    RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {}
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                failed(exception)
            } finally {
                local.update { it.copy(savingPermissions = false) }
            }
        }
    }

    // Sign-in (design 14.12)

    /** "Create set-up link": shown once on 14.9. */
    fun onCreateSetupLink() =
        work(MemberWork.SetupLink) {
            when (val result = repository.issueSetupLink(memberId)) {
                is RecentSignInResult.Done -> {
                    local.update { it.copy(issued = IssuedLinkShown.SetupLink(name, result.value)) }
                }

                RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {}
            }
        }

    /** "Done" on 14.9, once the sheet is off screen: the link is forgotten. */
    fun onIssuedDone() {
        local.update { it.copy(issued = null) }
    }

    /** "Set one-time password": the sheet opens empty. */
    fun onOneTimePassword() {
        local.update { it.copy(oneTimePassword = OneTimePasswordForm()) }
    }

    fun onOneTimePasswordChange(password: String) {
        local.update { state ->
            val form = state.oneTimePassword ?: return@update state
            if (form.submitting || form.set) return@update state
            state.copy(oneTimePassword = form.copy(password = password, rejections = emptySet()))
        }
    }

    /** "Set password" in the sheet: once set, the sheet shows the password this once, to copy. */
    fun onOneTimePasswordSubmitted() {
        val form = local.value.oneTimePassword ?: return
        if (form.submitting || form.set) return
        if (form.lengthRejection != null) {
            local.update { it.copy(oneTimePassword = form.copy(checked = true)) }
            return
        }
        local.update { it.copy(oneTimePassword = form.copy(checked = true, submitting = true)) }
        viewModelScope.launch {
            try {
                val result = repository.setOneTimePassword(memberId, form.password)
                local.update { state ->
                    val open = state.oneTimePassword ?: return@update state
                    state.copy(oneTimePassword = open.copy(submitting = false, set = result is RecentSignInResult.Done))
                }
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

    /** The sheet closed by Cancel, Done, Back or a swipe: the password is forgotten. */
    fun onOneTimePasswordDismissed() {
        local.update { it.copy(oneTimePassword = null) }
    }

    /** "Unlink": the dialog asks first. */
    fun onUnlink(link: SsoLinkItem) = confirm(MemberConfirmation.Unlink(link))

    /** "End all sessions": the dialog asks first. */
    fun onEndSessions() = confirm(MemberConfirmation.EndSessions)

    // Access (designs 14.6 and 14.13)

    /** "Make admin" or "Remove admin", with Undo; an admin on their own row asks first ("Stop being admin"). */
    fun onToggleAdmin() {
        val member = uiState.value.loadedMember ?: return
        if (uiState.value.isSelf) {
            confirm(MemberConfirmation.StopBeingAdmin)
        } else {
            setAdmin(member, !member.isAdmin, undoable = true)
        }
    }

    /** "Disable" or "Enable", with Undo. */
    fun onToggleDisabled() {
        val member = uiState.value.loadedMember ?: return
        setDisabled(member, member.state != MemberState.Disabled, undoable = true)
    }

    /** Undo on the snackbar [notice] showed. */
    fun onUndo(notice: MemberNotice) {
        val member = uiState.value.loadedMember ?: return
        when (notice) {
            is MemberNotice.AdminChanged -> if (notice.undoable) setAdmin(member, !notice.isAdmin, undoable = false)
            is MemberNotice.DisabledChanged -> if (notice.undoable) setDisabled(member, !notice.disabled, undoable = false)
            else -> Unit
        }
    }

    /** "Remove member": 14.13 asks first. */
    fun onRemove() = confirm(MemberConfirmation.Remove)

    /** The dialog's Cancel, Back or a tap outside it. */
    fun onConfirmationDismissed() {
        local.update { it.copy(confirming = null) }
    }

    /** The dialog's red or primary button. */
    fun onConfirmed() {
        val confirmation = local.value.confirming ?: return
        local.update { it.copy(confirming = null) }
        when (confirmation) {
            is MemberConfirmation.Unlink -> unlink(confirmation.link)
            MemberConfirmation.EndSessions -> endSessions()
            MemberConfirmation.Remove -> remove()
            MemberConfirmation.StopBeingAdmin -> stopBeingAdmin()
        }
    }

    private fun unlink(link: SsoLinkItem) =
        work(MemberWork.Unlink) {
            when (repository.unlinkMemberSso(memberId, link.id)) {
                is RecentSignInResult.Done -> {
                    noticeChannel.send(MemberNotice.Unlinked(name, link.providerName))
                }

                RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {}
            }
        }

    private fun endSessions() =
        work(MemberWork.EndSessions) {
            when (val result = repository.endMemberSessions(memberId)) {
                is RecentSignInResult.Done -> {
                    noticeChannel.send(MemberNotice.SessionsEnded(result.value))
                }

                RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {}
            }
        }

    private fun remove() {
        val removedName = name
        work(MemberWork.Remove) {
            when (repository.removeMember(memberId)) {
                is RecentSignInResult.Done -> {
                    removals.removed(removedName)
                    leftChannel.send(Unit)
                }

                RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {}
            }
        }
    }

    private fun stopBeingAdmin() =
        work(MemberWork.Admin) {
            when (repository.setMemberAdmin(memberId, isAdmin = false)) {
                is RecentSignInResult.Done -> {
                    // The viewer acts as a Parent from now on: their own row's page shows what a Parent sees.
                    refreshSession()
                    noticeChannel.send(MemberNotice.StoppedBeingAdmin)
                }

                RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {}
            }
        }

    private fun setAdmin(
        member: AdminMember,
        isAdmin: Boolean,
        undoable: Boolean,
    ) = work(MemberWork.Admin) {
        when (repository.setMemberAdmin(memberId, isAdmin)) {
            is RecentSignInResult.Done -> {
                noticeChannel.send(MemberNotice.AdminChanged(member.displayName, isAdmin, undoable))
            }

            RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {}
        }
    }

    private fun setDisabled(
        member: AdminMember,
        disabled: Boolean,
        undoable: Boolean,
    ) = work(MemberWork.Disabled) {
        when (repository.setMemberDisabled(memberId, disabled)) {
            is RecentSignInResult.Done -> {
                noticeChannel.send(MemberNotice.DisabledChanged(member.displayName, disabled, undoable))
            }

            RecentSignInResult.Cancelled, RecentSignInResult.HandedOff -> {}
        }
    }

    private fun confirm(confirmation: MemberConfirmation) {
        local.update { it.copy(confirming = confirmation) }
    }

    /** Runs [write] as [kind], unless one of its kind is on its way already; a failure says why. */
    private fun work(
        kind: MemberWork,
        write: suspend () -> Unit,
    ) {
        if (kind in local.value.working) return
        local.update { it.copy(working = it.working + kind) }
        viewModelScope.launch {
            try {
                write()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                failed(exception)
            } finally {
                local.update { it.copy(working = it.working - kind) }
            }
        }
    }

    /** Says why [exception] refused the change; a member gone meanwhile loads the list again, so 11.14 shows. */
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

    /** [load]'s states while the viewer has [tab], as the server refuses a tab's data to anyone else. */
    private fun <T> Flow<List<MemberTab>>.loadedWhile(
        tab: MemberTab,
        load: () -> Flow<LoadState<T>>,
    ): Flow<LoadState<T>> =
        map { tab in it }
            .distinctUntilChanged()
            .flatMapLatest { offered -> if (offered) load() else flowOf(LoadState.Loading) }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

private data class TabData(
    val profile: LoadState<MemberProfile>,
    val permissions: LoadState<List<MemberPermission>>,
    val ssoLinks: LoadState<List<SsoLinkItem>>,
)

/** What "Save changes" sends: only the fields that differ from [saved]. */
private fun MemberProfileForm.changeFrom(saved: AdminMember): MemberProfileChange =
    MemberProfileChange(
        displayName = displayName.trim().takeIf { it != saved.displayName },
        username = username.trim().takeIf { it != saved.username },
        colour = colour.takeIf { it != saved.colour },
        birthday = if (birthday != saved.birthday) FieldChange(birthday) else null,
    )
