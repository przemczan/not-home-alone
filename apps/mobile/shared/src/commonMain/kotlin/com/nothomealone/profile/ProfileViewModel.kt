package com.nothomealone.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.upload.TusException
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.profile.image.LoadedPhoto
import com.nothomealone.profile.image.PhotoProcessor
import com.nothomealone.profile.image.PhotoUnreadableException
import com.nothomealone.profile.image.PickedPhoto
import com.nothomealone.ui.components.CropRect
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

/**
 * The member's own profile (designs 4.1–4.4): the name and colour as a draft saved with "Save changes",
 * the language, time zone, birthday and photo saved as soon as they're chosen, the web links and Sign out.
 */
class ProfileViewModel(
    private val repository: ProfileRepository,
    private val photoProcessor: PhotoProcessor,
    private val authRepository: AuthRepository,
    private val browserLauncher: BrowserLauncher,
) : ViewModel() {
    private val draft = MutableStateFlow<NameAndColour?>(null)
    private val progress = MutableStateFlow(ProfileProgress())
    private val noticeChannel = Channel<ProfileNotice>(Channel.BUFFERED)

    /** The picked photo being read for the crop screen; cancelled when the member cancels or picks another. */
    private var photoLoad: Job? = null

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ProfileNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<ProfileUiState> =
        combine(repository.profile, draft, progress, authRepository.session) { profile, draft, progress, session ->
            ProfileUiState(
                profile = profile,
                draft = draft,
                progress = progress,
                serverOrigin = (session as? SessionState.SignedIn)?.server?.origin,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ProfileUiState())

    /** Loads the profile again, such as on coming back to the app after a change on the web. */
    suspend fun refresh() = repository.refresh()

    fun onDisplayNameChange(displayName: String) = editDraft { it.copy(displayName = displayName) }

    fun onColourChange(colour: String) = editDraft { it.copy(colour = colour) }

    /** "Save changes": only enabled once the name or colour changed, so [ProfileUiState.canSave] guards it. */
    fun onSave() {
        val state = uiState.value
        if (!state.canSave) return
        val draft = state.draft ?: return
        progress.update { it.copy(saving = true) }
        viewModelScope.launch {
            try {
                repository.change(ProfileChange.NameAndColour(draft.displayName.trim(), draft.colour))
                this@ProfileViewModel.draft.value = null
                noticeChannel.send(ProfileNotice.Saved)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                noticeChannel.send(ProfileNotice.SaveFailed)
            } finally {
                progress.update { it.copy(saving = false) }
            }
        }
    }

    /** "Discard" in the dialog back with unsaved changes asks. */
    fun onDiscard() {
        draft.value = null
    }

    /** Null follows the instance's default. */
    fun onLanguageChosen(language: String?) = saveAtOnce(ProfileChange.Language(language))

    /** Null follows the family's zone. */
    fun onTimeZoneChosen(timeZone: String?) = saveAtOnce(ProfileChange.TimeZone(timeZone))

    /** Null removes it. */
    fun onBirthdayChosen(birthday: Birthday?) = saveAtOnce(ProfileChange.BirthdayChange(birthday))

    /** A photo from the camera or the gallery: read for the crop screen (design 4.3), which opens meanwhile. */
    fun onPhotoPicked(photo: PickedPhoto) {
        photoLoad?.cancel()
        progress.update { it.copy(crop = CropState.Loading) }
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
                        progress.update { it.copy(crop = null) }
                        noticeChannel.send(ProfileNotice.PhotoUnreadable)
                        return@launch
                    }
                progress.update { it.copy(crop = CropState.Ready(loaded)) }
            }
    }

    /** "Cancel" or back on the crop screen: the photo stays as it was. */
    fun onCropCancelled() {
        // A photo still loading is discarded as its load is cancelled.
        photoLoad?.cancel()
        photoLoad = null
        val crop = progress.value.crop
        progress.update { it.copy(crop = null) }
        if (crop is CropState.Ready) photoProcessor.discard(crop.photo.photo)
    }

    /**
     * "Done": crops [crop] of the photo turned [quarterTurns] quarter turns left, shows it at once, and
     * uploads it as the avatar.
     */
    fun onCropDone(
        crop: CropRect,
        quarterTurns: Int,
    ) {
        val ready = progress.value.crop as? CropState.Ready ?: return
        val photo = ready.photo.photo
        val replacing = (uiState.value.profile as? LoadState.Content)?.data?.avatarUrl
        progress.update { it.copy(crop = null) }
        viewModelScope.launch {
            try {
                val jpeg = photoProcessor.cropToAvatar(photo, crop, quarterTurns)
                progress.update { it.copy(pendingPhoto = PendingPhoto(jpeg, replacing, uploading = true)) }
                repository.setPhoto(jpeg)
                progress.update { it.copy(pendingPhoto = it.pendingPhoto?.copy(uploading = false)) }
                noticeChannel.send(ProfileNotice.Saved)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                progress.update { it.copy(pendingPhoto = null) }
                noticeChannel.send(photoNoticeOf(exception))
            } finally {
                photoProcessor.discard(photo)
            }
        }
    }

    /** "Remove photo": at once, and the initials show in the member's colour again. */
    fun onRemovePhoto() {
        progress.update { it.copy(pendingPhoto = null) }
        viewModelScope.launch {
            try {
                repository.removePhoto()
                noticeChannel.send(ProfileNotice.Saved)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                noticeChannel.send(ProfileNotice.SaveFailed)
            }
        }
    }

    /**
     * "Confirm" or "Send again" in the email dialog: a link to the address waiting to be confirmed, and a
     * notice saying where it went or why it didn't. An address no longer waiting, such as one confirmed or
     * dropped on the web meanwhile, loads the profile again instead.
     */
    fun onConfirmEmail() {
        val state = uiState.value
        if (state.progress.sendingConfirmation) return
        val address = (state.profile as? LoadState.Content)?.data?.pendingEmail?.address ?: return
        progress.update { it.copy(sendingConfirmation = true) }
        viewModelScope.launch {
            try {
                repository.sendEmailConfirmation()
                noticeChannel.send(ProfileNotice.EmailLinkSent(address))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                val type = (exception as? ApiProblemException)?.problem?.type
                // The profile the dialog showed is out of date: what it shows now says the rest.
                if (type == NO_PENDING_EMAIL || type == EMAIL_NOT_SET) refreshQuietly()
                emailNoticeOf(type, address)?.let { noticeChannel.send(it) }
            } finally {
                progress.update { it.copy(sendingConfirmation = false) }
            }
        }
    }

    /**
     * "Change it, or use a linked account's email, on the web" in the email dialog: both ask for a recent
     * sign-in the app can't renew, so this opens Account › Profile on the web.
     */
    fun onOpenEmailOnWeb() = openOnWeb(WebPaths.PROFILE)

    /** "Delete account": leaving the family is on the web's account page (accounts-and-access 0014). */
    fun onOpenDeleteAccount() = openOnWeb(WebPaths.PROFILE)

    /** "Manage children", for Parents (accounts-and-access 0012). */
    fun onOpenManageChildren() = openOnWeb(WebPaths.MEMBERS)

    /** "Sign out": asks first only while changes wait to be sent (design 4.4). */
    fun onSignOut() {
        viewModelScope.launch {
            val queued = authRepository.queuedChanges()
            if (queued == 0) authRepository.signOut() else progress.update { it.copy(unsentChanges = queued) }
        }
    }

    fun onConfirmSignOut() {
        progress.update { it.copy(unsentChanges = 0) }
        viewModelScope.launch { authRepository.signOut() }
    }

    fun onCancelSignOut() {
        progress.update { it.copy(unsentChanges = 0) }
    }

    private fun editDraft(edit: (NameAndColour) -> NameAndColour) {
        val profile = (uiState.value.profile as? LoadState.Content)?.data ?: return
        draft.update { current -> edit(current ?: NameAndColour(profile.displayName, profile.colour)) }
    }

    private fun saveAtOnce(change: ProfileChange) {
        viewModelScope.launch {
            try {
                repository.change(change)
                noticeChannel.send(ProfileNotice.Saved)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                noticeChannel.send(ProfileNotice.SaveFailed)
            }
        }
    }

    private suspend fun refreshQuietly() {
        try {
            repository.refresh()
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            // The profile stays as loaded, which the screen's state shows.
        }
    }

    private fun openOnWeb(path: String) {
        val origin = (authRepository.session.value as? SessionState.SignedIn)?.server?.origin ?: return
        browserLauncher.openInTab(origin + path)
    }

    private object WebPaths {
        const val PROFILE = "/account/profile"
        const val MEMBERS = "/members"
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** The name and colour as edited, before "Save changes". */
data class NameAndColour(
    val displayName: String,
    val colour: String,
)

/** The photo on its way to the crop screen. */
sealed interface CropState {
    data object Loading : CropState

    class Ready(
        val photo: LoadedPhoto,
    ) : CropState
}

/**
 * A new photo shown at once: while it uploads, and after until the profile loaded again shows the avatar
 * that replaced [replacing].
 */
class PendingPhoto(
    val jpeg: ByteArray,
    val replacing: String?,
    val uploading: Boolean,
) {
    fun copy(uploading: Boolean) = PendingPhoto(jpeg, replacing, uploading)
}

/** What is going on besides the profile itself. */
data class ProfileProgress(
    val saving: Boolean = false,
    val crop: CropState? = null,
    val pendingPhoto: PendingPhoto? = null,
    /** A confirmation link is on its way to the address waiting to be confirmed. */
    val sendingConfirmation: Boolean = false,
    /** The changes "Sign out" warns about; 0 with no dialog. */
    val unsentChanges: Int = 0,
)

data class ProfileUiState(
    val profile: LoadState<Profile> = LoadState.Loading,
    val draft: NameAndColour? = null,
    val progress: ProfileProgress = ProfileProgress(),
    val serverOrigin: String? = null,
) {
    private val loaded: Profile? get() = (profile as? LoadState.Content)?.data

    val displayName: String get() = draft?.displayName ?: loaded?.displayName.orEmpty()

    val colour: String get() = draft?.colour ?: loaded?.colour ?: memberColours.first()

    val hasUnsavedChanges: Boolean
        get() {
            val loaded = loaded ?: return false
            val draft = draft ?: return false
            return draft.displayName.trim() != loaded.displayName || draft.colour != loaded.colour
        }

    val displayNameValid: Boolean get() = displayName.trim().length in 1..DISPLAY_NAME_MAX_LENGTH

    val canSave: Boolean get() = hasUnsavedChanges && displayNameValid && !progress.saving

    /** The new photo while it uploads and until the profile shows it, as JPEG bytes. */
    val pendingPhoto: ByteArray?
        get() {
            val pending = progress.pendingPhoto ?: return null
            return pending.jpeg.takeIf { pending.uploading || loaded?.avatarUrl == pending.replacing }
        }

    /** Where the avatar downloads, absolute; null shows the initials. */
    val avatarPhotoUrl: String?
        get() {
            val avatarUrl = loaded?.avatarUrl ?: return null
            return serverOrigin?.let { it + avatarUrl }
        }

    val hasPhoto: Boolean get() = pendingPhoto != null || avatarPhotoUrl != null

    /** "Manage children" shows only to Parents. */
    val isParent: Boolean get() = loaded?.role == MemberRole.Parent

    companion object {
        /** The contracts' `DISPLAY_NAME_MAX_LENGTH`. */
        const val DISPLAY_NAME_MAX_LENGTH: Int = 60
    }
}

/** A snackbar on the profile. */
sealed interface ProfileNotice {
    /** "Profile saved". */
    data object Saved : ProfileNotice

    data object SaveFailed : ProfileNotice

    /** The picked file isn't an image the phone can read. */
    data object PhotoUnreadable : ProfileNotice

    /** `avatar-unusable` with the [reasons] the app knows, in the contracts' order; none for the generic message. */
    data class PhotoRefused(
        val reasons: List<AvatarRefusal>,
    ) : ProfileNotice

    data object PhotoTooLarge : ProfileNotice

    data object StorageNearlyFull : ProfileNotice

    data object UploadFailed : ProfileNotice

    /** A confirmation link went to [address]. */
    data class EmailLinkSent(
        val address: String,
    ) : ProfileNotice

    /** `email-not-set`: no mail server is set up, so [address] can't be confirmed yet. */
    data class EmailNotSet(
        val address: String,
    ) : ProfileNotice

    /** `email-sending-failed`: the mail server didn't take the link to [address]. */
    data class EmailSendingFailed(
        val address: String,
    ) : ProfileNotice

    /** `rate-limited`: too many links in an hour. */
    data object EmailRateLimited : ProfileNotice
}

/** Why the server refused a photo, as an `avatar-unusable` problem's reasons (packages/contracts/src/problem.ts). */
enum class AvatarRefusal(
    val reason: String,
) {
    NotOwnUpload("not-own-upload"),
    UnsupportedType("unsupported-type"),
    TooManyPixels("too-many-pixels"),
}

private const val AVATAR_UNUSABLE = "/problems/avatar-unusable"
private const val NO_PENDING_EMAIL = "/problems/no-pending-email"
private const val EMAIL_NOT_SET = "/problems/email-not-set"
private const val EMAIL_SENDING_FAILED = "/problems/email-sending-failed"
private const val RATE_LIMITED = "/problems/rate-limited"

/** What a failed link to [address] says, by its problem [type]; none for `no-pending-email`, which loads again. */
internal fun emailNoticeOf(
    type: String?,
    address: String,
): ProfileNotice? =
    when (type) {
        NO_PENDING_EMAIL -> null
        EMAIL_NOT_SET -> ProfileNotice.EmailNotSet(address)
        EMAIL_SENDING_FAILED -> ProfileNotice.EmailSendingFailed(address)
        RATE_LIMITED -> ProfileNotice.EmailRateLimited
        else -> ProfileNotice.SaveFailed
    }

internal fun photoNoticeOf(exception: Exception): ProfileNotice =
    when {
        exception is PhotoUnreadableException -> {
            ProfileNotice.PhotoUnreadable
        }

        exception is TusException.UploadTooLarge -> {
            ProfileNotice.PhotoTooLarge
        }

        exception is TusException.StorageNearlyFull -> {
            ProfileNotice.StorageNearlyFull
        }

        exception is ApiProblemException && exception.problem.type == AVATAR_UNUSABLE -> {
            ProfileNotice.PhotoRefused(AvatarRefusal.entries.filter { it.reason in exception.problem.reasons })
        }

        else -> {
            ProfileNotice.UploadFailed
        }
    }
