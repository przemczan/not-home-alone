package com.nothomealone.profile

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.upload.TusException
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.profile.image.LoadedPhoto
import com.nothomealone.profile.image.PhotoProcessor
import com.nothomealone.profile.image.PhotoUnreadableException
import com.nothomealone.profile.image.PickedPhoto
import com.nothomealone.shell.confirm.ConfirmedAct
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.shell.confirm.RecentSignInRunner
import com.nothomealone.shell.signout.SignOutPrompt
import com.nothomealone.shell.signout.SignOutQuestion
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.CropRect
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * The member's own profile: each change saved on its own, what is typed with its Save and what is picked at once,
 * the photo and its crop, the email's confirmation, signing out and deleting the account.
 */
class ProfileViewModel(
    private val repository: ProfileRepository,
    private val photoProcessor: PhotoProcessor,
    private val authRepository: AuthRepository,
    private val browserLauncher: BrowserLauncher,
    private val recentSignIn: RecentSignInRunner,
    offlineState: OfflineState,
) : ViewModel() {
    private val progress = MutableStateFlow(ProfileProgress())
    private val signOutPrompt = SignOutPrompt(authRepository, viewModelScope)
    private val noticeChannel = Channel<ProfileNotice>(Channel.BUFFERED)

    /** The picked photo being read for the crop screen; cancelled when the member cancels or picks another. */
    private var photoLoad: Job? = null

    /** The last colour picked on its way to the server; the next one waits for it, so the last picked is the one kept. */
    private var colourSave: Job? = null

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<ProfileNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<ProfileUiState> =
        combine(
            repository.profile,
            progress,
            authRepository.session,
            offlineState.offline,
            signOutPrompt.question,
        ) { profile, progress, session, offline, signOut ->
            ProfileUiState(
                profile = profile,
                progress = progress,
                serverOrigin = (session as? SessionState.SignedIn)?.server?.origin,
                offline = offline != null,
                signOut = signOut,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), ProfileUiState())

    /** Loads the profile again, such as on coming back to the app after a change on the web. */
    suspend fun refresh() = repository.refresh()

    /** "Save the name": one that isn't valid is never sent. */
    fun onSaveName(displayName: String) {
        if (!ProfileUiState.isValidDisplayName(displayName)) return
        saveTyped(ProfileChange.DisplayName(displayName.trim()), ProfileNotice.NameSaved)
    }

    /** Null removes it. */
    fun onSaveBirthday(birthday: Birthday?) =
        saveTyped(
            ProfileChange.BirthdayChange(birthday),
            if (birthday == null) ProfileNotice.BirthdayRemoved else ProfileNotice.BirthdaySaved,
        )

    /** A colour shows as picked at once, and the one before it comes back when it can't be saved. */
    fun onColourChosen(colour: String) {
        if (loadedProfile() == null || colour == uiState.value.colour) return
        val picked = PickedColour(colour)
        progress.update { it.copy(pickedColour = picked) }
        val before = colourSave
        colourSave =
            viewModelScope.launch {
                before?.join()
                val replacing = loadedProfile()?.colour
                val saved = attempt(ProfileNotice.SaveFailed) { repository.change(ProfileChange.Colour(colour)) }
                if (saved) forgetOnceLoaded(picked, replacing) else forget(picked)
            }
    }

    /** Shows the profile's own colour again once it no longer has the one [picked] took the place of, [replacing]. */
    private fun forgetOnceLoaded(
        picked: PickedColour,
        replacing: String?,
    ) {
        viewModelScope.launch {
            repository.profile.first { it is LoadState.Content && it.data.colour != replacing }
            forget(picked)
        }
    }

    private fun forget(picked: PickedColour) = progress.update { if (it.pickedColour === picked) it.copy(pickedColour = null) else it }

    /** Null follows the instance's default. */
    fun onLanguageChosen(language: String?) = saveAtOnce(ProfileChange.Language(language))

    /** Null follows the family's zone. */
    fun onTimeZoneChosen(timeZone: String?) = saveAtOnce(ProfileChange.TimeZone(timeZone))

    /** A photo from the camera or the gallery: read for the crop screen which opens meanwhile. */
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

    /** The cross or Back on the crop screen: the photo stays as it was. */
    fun onCropCancelled() {
        // A photo still loading is discarded as its load is cancelled.
        photoLoad?.cancel()
        photoLoad = null
        val crop = progress.value.crop
        progress.update { it.copy(crop = null) }
        if (crop is CropState.Ready) photoProcessor.discard(crop.photo.photo)
    }

    /**
     * "Use this photo": crops [crop] of the photo turned [quarterTurns] quarter turns left, shows it at once, and
     * uploads it as the avatar.
     */
    fun onCropDone(
        crop: CropRect,
        quarterTurns: Int,
    ) {
        val ready = progress.value.crop as? CropState.Ready ?: return
        val photo = ready.photo.photo
        val replacing = loadedProfile()?.avatarUrl
        progress.update { it.copy(crop = null) }
        viewModelScope.launch {
            try {
                val jpeg = photoProcessor.cropToAvatar(photo, crop, quarterTurns)
                progress.update { it.copy(pendingPhoto = PendingPhoto(jpeg, replacing, uploading = true)) }
                repository.setPhoto(jpeg)
                progress.update { it.copy(pendingPhoto = it.pendingPhoto?.copy(uploading = false)) }
                noticeChannel.send(ProfileNotice.PhotoSaved)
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
            if (attempt(ProfileNotice.SaveFailed) { repository.removePhoto() }) noticeChannel.send(ProfileNotice.PhotoRemoved)
        }
    }

    /**
     * "Send the link" or "Send again" in the email panel: a link to the address waiting to be confirmed, and a
     * notice saying where it went or why it didn't. An address no longer waiting, such as one confirmed or
     * dropped on the web meanwhile, loads the profile again instead.
     */
    fun onConfirmEmail() {
        if (progress.value.sendingConfirmation) return
        val address = loadedProfile()?.pendingEmail?.address ?: return
        progress.update { it.copy(sendingConfirmation = true) }
        viewModelScope.launch {
            try {
                repository.sendEmailConfirmation()
                noticeChannel.send(ProfileNotice.EmailLinkSent(address))
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                val type = (exception as? ApiProblemException)?.problem?.type
                // The profile the panel showed is out of date: what it shows now says the rest.
                if (type == NO_PENDING_EMAIL || type == EMAIL_NOT_SET) refreshQuietly()
                emailNoticeOf(type, address)?.let { noticeChannel.send(it) }
            } finally {
                progress.update { it.copy(sendingConfirmation = false) }
            }
        }
    }

    /**
     * "Open on the web", and changing the email or using a linked account's: both ask for a recent sign-in and more
     * of a form than the app has.
     */
    fun onOpenOnWeb() {
        val origin = (authRepository.session.value as? SessionState.SignedIn)?.server?.origin ?: return
        browserLauncher.openInTab(origin + WebPaths.PROFILE)
    }

    fun onSignOut() = signOutPrompt.ask()

    fun onConfirmSignOut() = signOutPrompt.confirm()

    fun onCancelSignOut() = signOutPrompt.cancel()

    /**
     * Deletes the member's own account, once they confirmed it's them when their last sign-in is too old. The server
     * has ended the session by then, so the phone only forgets it.
     */
    fun onDeleteAccount() {
        if (progress.value.deletingAccount) return
        progress.update { it.copy(deletingAccount = true) }
        viewModelScope.launch {
            try {
                val result = recentSignIn.run(WebPaths.PROFILE, ConfirmedAct.DeletingAccount) { repository.deleteAccount() }
                if (result is RecentSignInResult.Done) authRepository.sessionEnded()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                val lastAdmin = (exception as? ApiProblemException)?.problem?.type == LAST_ADMIN
                noticeChannel.send(if (lastAdmin) ProfileNotice.LastAdmin else ProfileNotice.DeleteFailed)
            } finally {
                progress.update { it.copy(deletingAccount = false) }
            }
        }
    }

    private fun loadedProfile(): Profile? = (uiState.value.profile as? LoadState.Content)?.data

    /** Saves what a panel's wide button sends, which waits meanwhile; the panel closes on [saved]. */
    private fun saveTyped(
        change: ProfileChange,
        saved: ProfileNotice,
    ) {
        if (progress.value.saving) return
        progress.update { it.copy(saving = true) }
        viewModelScope.launch {
            try {
                if (attempt(ProfileNotice.SaveFailed) { repository.change(change) }) noticeChannel.send(saved)
            } finally {
                progress.update { it.copy(saving = false) }
            }
        }
    }

    private fun saveAtOnce(change: ProfileChange) {
        viewModelScope.launch {
            if (attempt(ProfileNotice.SaveFailed) { repository.change(change) }) noticeChannel.send(ProfileNotice.Saved)
        }
    }

    /** Whether [write] was made; when it wasn't, the member is told [failed]. */
    private suspend fun attempt(
        failed: ProfileNotice,
        write: suspend () -> Unit,
    ): Boolean =
        try {
            write()
            true
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            noticeChannel.send(failed)
            false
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

    private object WebPaths {
        const val PROFILE = "/account/profile"
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** A colour just picked, shown at once: while it is saved, and after until the profile loaded again has it. */
class PickedColour(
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
    /** The name or the birthday is being saved. */
    val saving: Boolean = false,
    val pickedColour: PickedColour? = null,
    val crop: CropState? = null,
    val pendingPhoto: PendingPhoto? = null,
    /** A confirmation link is on its way to the address waiting to be confirmed. */
    val sendingConfirmation: Boolean = false,
    val deletingAccount: Boolean = false,
)

data class ProfileUiState(
    val profile: LoadState<Profile> = LoadState.Loading,
    val progress: ProfileProgress = ProfileProgress(),
    val serverOrigin: String? = null,
    val offline: Boolean = false,
    /** Null while it isn't asked. */
    val signOut: SignOutQuestion? = null,
) {
    private val loaded: Profile? get() = (profile as? LoadState.Content)?.data

    val colour: String
        get() = progress.pickedColour?.colour ?: loaded?.colour ?: memberColours.first()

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

    companion object {
        /** The contracts' `DISPLAY_NAME_MAX_LENGTH`. */
        const val DISPLAY_NAME_MAX_LENGTH: Int = 60

        fun isValidDisplayName(displayName: String): Boolean = displayName.trim().length in 1..DISPLAY_NAME_MAX_LENGTH
    }
}

/** A snackbar on the profile. */
sealed interface ProfileNotice {
    /** A pick that closed its panel: "Profile saved". */
    data object Saved : ProfileNotice

    data object NameSaved : ProfileNotice

    data object BirthdaySaved : ProfileNotice

    data object BirthdayRemoved : ProfileNotice

    data object PhotoSaved : ProfileNotice

    data object PhotoRemoved : ProfileNotice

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

    /** The family's last admin can't delete their account. */
    data object LastAdmin : ProfileNotice

    data object DeleteFailed : ProfileNotice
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
private const val LAST_ADMIN = "/problems/last-admin"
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
