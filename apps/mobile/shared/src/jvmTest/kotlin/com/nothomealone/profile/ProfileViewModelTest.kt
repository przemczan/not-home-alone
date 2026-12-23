package com.nothomealone.profile

import androidx.compose.ui.graphics.ImageBitmap
import app.cash.turbine.test
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.QueuedChangesCounter
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.upload.TusException
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.profile.image.LoadedPhoto
import com.nothomealone.profile.image.PhotoProcessor
import com.nothomealone.profile.image.PhotoUnreadableException
import com.nothomealone.profile.image.PickedPhoto
import com.nothomealone.shell.confirm.ConfirmedAct
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.shell.confirm.RecentSignInRunner
import com.nothomealone.shell.signout.SignOutQuestion
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.StartedViewModels
import com.nothomealone.ui.components.CropRect
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Instant

class FakeProfileRepository(
    initial: Profile,
) : ProfileRepository {
    val state = MutableStateFlow<LoadState<Profile>>(LoadState.Content(initial, Instant.parse("2026-12-16T08:00:00Z")))
    val changes = mutableListOf<ProfileChange>()
    val photos = mutableListOf<ByteArray>()
    var removals = 0
    var failure: Exception? = null
    var refreshes = 0
    var confirmations = 0
    var deletions = 0
    override val profile = state

    override suspend fun refresh() {
        refreshes++
    }

    override suspend fun change(change: ProfileChange) {
        failure?.let { throw it }
        changes += change
    }

    override suspend fun setPhoto(jpeg: ByteArray) {
        failure?.let { throw it }
        photos += jpeg
    }

    override suspend fun removePhoto() {
        failure?.let { throw it }
        removals++
    }

    override suspend fun sendEmailConfirmation() {
        failure?.let { throw it }
        confirmations++
    }

    override suspend fun deleteAccount() {
        failure?.let { throw it }
        deletions++
    }
}

class FakePhotoProcessor : PhotoProcessor {
    var loadGate: CompletableDeferred<Unit>? = null
    var unreadable = false
    var cropFailure: Exception? = null
    val loaded = mutableListOf<PickedPhoto>()
    val discarded = mutableListOf<PickedPhoto>()
    val crops = mutableListOf<Triple<PickedPhoto, CropRect, Int>>()
    val avatar = byteArrayOf(9, 8, 7)

    override suspend fun load(photo: PickedPhoto): LoadedPhoto {
        loaded += photo
        loadGate?.await()
        if (unreadable) throw PhotoUnreadableException()
        return LoadedPhoto(photo, ImageBitmap(2, 2), 2, 2)
    }

    override suspend fun cropToAvatar(
        photo: PickedPhoto,
        crop: CropRect,
        quarterTurns: Int,
    ): ByteArray {
        cropFailure?.let { throw it }
        crops += Triple(photo, crop, quarterTurns)
        return avatar
    }

    override fun discard(photo: PickedPhoto) {
        discarded += photo
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class ProfileViewModelTest {
    private val directory = Files.createTempDirectory("profile-view-model-test")
    private val opened = mutableListOf<String>()
    private val picked = PickedPhoto("content://photo/1", isCapture = true)
    private val original =
        Profile(
            username = "anna",
            displayName = "Anna",
            colour = "blue",
            avatarUrl = "/api/v1/files/f1",
            email = "anna@example.com",
            pendingEmail = PendingEmail("anna@new.example", linkExpiresAt = null),
            emailConfirmationAvailable = true,
            language = "pl",
            timeZone = null,
            familyTimeZone = "Europe/Warsaw",
            birthday = null,
            role = MemberRole.Parent,
            isAdmin = true,
        )
    private val repository = FakeProfileRepository(original)
    private val processor = FakePhotoProcessor()

    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String): Boolean {
                opened += url
                return true
            }

            override fun openExternally(url: String) = true
        }

    /** How the member answers "Confirm it's you"; null makes the write at once. */
    private var unconfirmed: RecentSignInResult<Nothing>? = null
    private val confirm =
        object : RecentSignInRunner {
            override suspend fun <T> run(
                webPath: String,
                act: ConfirmedAct?,
                write: suspend () -> T,
            ): RecentSignInResult<T> = unconfirmed ?: RecentSignInResult.Done(write())
        }

    private val viewModels = StartedViewModels()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        viewModels.end()
        Dispatchers.resetMain()
        directory.toFile().deleteRecursively()
    }

    private suspend fun TestScope.model(
        counters: List<QueuedChangesCounter> = emptyList(),
        profiles: ProfileRepository = repository,
    ): Pair<ProfileViewModel, SignedInFixture> {
        val fixture = SignedInFixture(backgroundScope, directory, counters.toMutableList())
        fixture.signIn()
        val model = viewModels.add(ProfileViewModel(profiles, processor, fixture.auth, browser, confirm, OfflineState(JvmNetworkMonitor())))
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model to fixture
    }

    private fun ProfileViewModel.state() = uiState.value

    @Test
    fun aNameIsSavedTrimmed() =
        runTest {
            val (model, _) = model()
            model.notices.test {
                model.onSaveName("  Ania  ")

                assertEquals(ProfileNotice.NameSaved, awaitItem())
                assertEquals(listOf<ProfileChange>(ProfileChange.DisplayName("Ania")), repository.changes)
                assertFalse(model.state().progress.saving)
            }
        }

    @Test
    fun aBlankOrTooLongNameIsNotSent() =
        runTest {
            val (model, _) = model()

            model.onSaveName("   ")
            model.onSaveName("x".repeat(ProfileUiState.DISPLAY_NAME_MAX_LENGTH + 1))
            assertEquals(0, repository.changes.size)

            model.onSaveName("x".repeat(ProfileUiState.DISPLAY_NAME_MAX_LENGTH))
            assertEquals(1, repository.changes.size)
        }

    @Test
    fun theLastColourPickedShowsAtOnceAndIsSavedLast() =
        runTest {
            val gate = CompletableDeferred<Unit>()
            val slow =
                object : ProfileRepository by repository {
                    override suspend fun change(change: ProfileChange) {
                        gate.await()
                        repository.change(change)
                    }
                }
            val (model, _) = model(profiles = slow)

            model.onColourChosen("teal")
            model.onColourChosen("#3a7bd5")
            assertEquals("#3a7bd5", model.state().colour)

            gate.complete(Unit)
            assertEquals(listOf<ProfileChange>(ProfileChange.Colour("teal"), ProfileChange.Colour("#3a7bd5")), repository.changes)
            assertEquals("#3a7bd5", model.state().colour)

            // Another colour from the web shows once the profile has loaded again.
            repository.state.value = LoadState.Content(original.copy(colour = "pink"), Instant.parse("2026-12-16T09:00:00Z"))
            assertEquals("pink", model.state().colour)

            // So does the one there was before the pick.
            repository.state.value = LoadState.Content(original, Instant.parse("2026-12-16T09:05:00Z"))
            assertEquals(original.colour, model.state().colour)
        }

    @Test
    fun aColourThatCouldNotBeSavedGoesBack() =
        runTest {
            val (model, _) = model()
            repository.failure = RuntimeException("offline")
            model.notices.test {
                model.onColourChosen("teal")

                assertEquals(ProfileNotice.SaveFailed, awaitItem())
                assertEquals("blue", model.state().colour)
            }
        }

    @Test
    fun languageTimeZoneAndBirthdayAreSavedAndSaySo() =
        runTest {
            val (model, _) = model()
            model.notices.test {
                model.onLanguageChosen(null)
                assertEquals(ProfileNotice.Saved, awaitItem())
                model.onTimeZoneChosen("Europe/London")
                assertEquals(ProfileNotice.Saved, awaitItem())
                model.onSaveBirthday(Birthday(day = 1, month = 2, year = 2000))
                assertEquals(ProfileNotice.BirthdaySaved, awaitItem())
                model.onSaveBirthday(null)
                assertEquals(ProfileNotice.BirthdayRemoved, awaitItem())
            }

            assertEquals(
                listOf(
                    ProfileChange.Language(null),
                    ProfileChange.TimeZone("Europe/London"),
                    ProfileChange.BirthdayChange(Birthday(day = 1, month = 2, year = 2000)),
                    ProfileChange.BirthdayChange(null),
                ),
                repository.changes,
            )
        }

    @Test
    fun anImmediateChangeThatFailsSaysSo() =
        runTest {
            val (model, _) = model()
            repository.failure = RuntimeException("offline")
            model.notices.test {
                model.onLanguageChosen("en")
                assertEquals(ProfileNotice.SaveFailed, awaitItem())
            }
        }

    @Test
    fun aPickedPhotoLoadsThenShowsTheCropper() =
        runTest {
            val (model, _) = model()
            processor.loadGate = CompletableDeferred()

            model.onPhotoPicked(picked)
            assertEquals(CropState.Loading, model.state().progress.crop)

            processor.loadGate!!.complete(Unit)
            val ready = assertIs<CropState.Ready>(model.state().progress.crop)
            assertEquals(picked, ready.photo.photo)
        }

    @Test
    fun cropDoneUploadsTheCroppedAvatar() =
        runTest {
            val (model, _) = model()
            model.notices.test {
                model.onPhotoPicked(picked)

                model.onCropDone(CropRect(left = 1, top = 2, size = 3), quarterTurns = 1)

                assertEquals(ProfileNotice.PhotoSaved, awaitItem())
                assertEquals(listOf(Triple(picked, CropRect(1, 2, 3), 1)), processor.crops)
                assertContentEquals(processor.avatar, repository.photos.single())
                assertEquals(listOf(picked), processor.discarded)
                assertNull(model.state().progress.crop)
                // Until the profile loads again, the new photo shows in place of the old one.
                assertContentEquals(processor.avatar, model.state().pendingPhoto)
                assertFalse(
                    model
                        .state()
                        .progress.pendingPhoto!!
                        .uploading,
                )
            }
        }

    @Test
    fun theNewPhotoShowsWhileItUploads() =
        runTest {
            val gate = CompletableDeferred<Unit>()
            val slow =
                object : ProfileRepository by repository {
                    override suspend fun setPhoto(jpeg: ByteArray) {
                        gate.await()
                    }
                }
            val (slowModel, _) = model(profiles = slow)

            slowModel.onPhotoPicked(picked)
            slowModel.onCropDone(CropRect(0, 0, 2), 0)

            assertTrue(
                slowModel
                    .state()
                    .progress.pendingPhoto!!
                    .uploading,
            )
            assertContentEquals(processor.avatar, slowModel.state().pendingPhoto)
            assertTrue(slowModel.state().hasPhoto)
            gate.complete(Unit)
            assertFalse(
                slowModel
                    .state()
                    .progress.pendingPhoto!!
                    .uploading,
            )
        }

    @Test
    fun theNewPhotoStopsShowingOnceTheProfileHasAnotherAvatar() =
        runTest {
            val (model, _) = model()
            model.onPhotoPicked(picked)
            model.onCropDone(CropRect(0, 0, 2), 0)
            assertContentEquals(processor.avatar, model.state().pendingPhoto)

            repository.state.value = LoadState.Content(original.copy(avatarUrl = "/api/v1/files/f2"), Instant.parse("2026-12-16T09:00:00Z"))

            assertNull(model.state().pendingPhoto)
            assertEquals("https://home.example/api/v1/files/f2", model.state().avatarPhotoUrl)
        }

    @Test
    fun cancellingTheCropDiscardsThePhoto() =
        runTest {
            val (model, _) = model()
            model.onPhotoPicked(picked)

            model.onCropCancelled()

            assertNull(model.state().progress.crop)
            assertEquals(listOf(picked), processor.discarded)
            assertTrue(repository.photos.isEmpty())
        }

    @Test
    fun cancellingWhileThePhotoLoadsDiscardsIt() =
        runTest {
            val (model, _) = model()
            processor.loadGate = CompletableDeferred()
            model.onPhotoPicked(picked)

            model.onCropCancelled()
            processor.loadGate!!.complete(Unit)

            assertNull(model.state().progress.crop)
            assertEquals(listOf(picked), processor.discarded)
        }

    @Test
    fun aPhotoPickedAfterCancellingIsTheOneCropped() =
        runTest {
            val (model, _) = model()
            val next = PickedPhoto("content://photo/2", isCapture = false)
            processor.loadGate = CompletableDeferred()
            model.onPhotoPicked(picked)
            model.onCropCancelled()

            model.onPhotoPicked(next)
            processor.loadGate!!.complete(Unit)

            val crop = assertIs<CropState.Ready>(model.state().progress.crop)
            assertEquals(next, crop.photo.photo)
            assertEquals(listOf(picked), processor.discarded)
        }

    @Test
    fun anUnreadablePhotoSaysSo() =
        runTest {
            val (model, _) = model()
            processor.unreadable = true
            model.notices.test {
                model.onPhotoPicked(picked)

                assertEquals(ProfileNotice.PhotoUnreadable, awaitItem())
                assertNull(model.state().progress.crop)
                assertEquals(listOf(picked), processor.discarded)
            }
        }

    @Test
    fun removingThePhotoSavesAtOnce() =
        runTest {
            val (model, _) = model()
            model.notices.test {
                model.onRemovePhoto()

                assertEquals(ProfileNotice.PhotoRemoved, awaitItem())
                assertEquals(1, repository.removals)
                assertNull(model.state().progress.pendingPhoto)
            }
        }

    @Test
    fun aFailedRemovalSaysSo() =
        runTest {
            val (model, _) = model()
            repository.failure = RuntimeException("offline")
            model.notices.test {
                model.onRemovePhoto()
                assertEquals(ProfileNotice.SaveFailed, awaitItem())
            }
        }

    private fun problem(vararg reasons: String) =
        ApiProblemException(
            ApiProblem(type = "/problems/avatar-unusable", title = "Unusable", status = 422, reasons = reasons.toList()),
            Headers.Empty,
        )

    private fun otherProblem(status: Int) =
        ApiProblemException(ApiProblem(type = "/problems/other", title = "Other", status = status), Headers.Empty)

    private suspend fun TestScope.noticeAfterFailing(failure: Exception): ProfileNotice {
        val (model, _) = model()
        repository.failure = failure
        var notice: ProfileNotice? = null
        model.notices.test {
            model.onPhotoPicked(picked)
            model.onCropDone(CropRect(0, 0, 2), 0)
            notice = awaitItem()
            assertNull(model.state().progress.pendingPhoto)
            assertNull(model.state().pendingPhoto)
            assertEquals(listOf(picked), processor.discarded)
        }
        return checkNotNull(notice)
    }

    @Test
    fun anUnusablePhotoListsTheKnownReasonsInOrder() =
        runTest {
            val notice = noticeAfterFailing(problem("too-many-pixels", "mystery", "not-own-upload"))

            assertEquals(
                ProfileNotice.PhotoRefused(listOf(AvatarRefusal.NotOwnUpload, AvatarRefusal.TooManyPixels)),
                notice,
            )
        }

    @Test
    fun anUnusablePhotoWithNoReasonsIsGeneric() =
        runTest {
            assertEquals(ProfileNotice.PhotoRefused(emptyList()), noticeAfterFailing(problem()))
        }

    @Test
    fun anUnusablePhotoWithOnlyUnknownReasonsIsGeneric() =
        runTest {
            assertEquals(ProfileNotice.PhotoRefused(emptyList()), noticeAfterFailing(problem("mystery")))
        }

    @Test
    fun aTooLargeUploadSaysSo() =
        runTest {
            assertEquals(
                ProfileNotice.PhotoTooLarge,
                noticeAfterFailing(TusException.UploadTooLarge(otherProblem(413), maxSize = 1000)),
            )
        }

    @Test
    fun aNearlyFullStorageSaysSo() =
        runTest {
            assertEquals(ProfileNotice.StorageNearlyFull, noticeAfterFailing(TusException.StorageNearlyFull(otherProblem(507))))
        }

    @Test
    fun anyOtherFailureIsAFailedUpload() =
        runTest {
            assertEquals(ProfileNotice.UploadFailed, noticeAfterFailing(RuntimeException("offline")))
        }

    @Test
    fun anUnrelatedProblemIsAFailedUpload() =
        runTest {
            assertEquals(ProfileNotice.UploadFailed, noticeAfterFailing(otherProblem(500)))
        }

    @Test
    fun aCropThatFailsIsAFailedUpload() =
        runTest {
            val (model, _) = model()
            processor.cropFailure = RuntimeException("out of memory")
            model.notices.test {
                model.onPhotoPicked(picked)
                model.onCropDone(CropRect(0, 0, 2), 0)

                assertEquals(ProfileNotice.UploadFailed, awaitItem())
                assertTrue(repository.photos.isEmpty())
            }
        }

    @Test
    fun theWebOpensOnTheServersProfile() =
        runTest {
            val (model, _) = model()

            model.onOpenOnWeb()

            assertEquals(listOf("https://home.example/account/profile"), opened)
        }

    @Test
    fun confirmingTheEmailSendsALinkAndSaysWhere() =
        runTest {
            val (model, _) = model()
            model.notices.test {
                model.onConfirmEmail()

                assertEquals(ProfileNotice.EmailLinkSent("anna@new.example"), awaitItem())
                assertEquals(1, repository.confirmations)
                assertFalse(model.state().progress.sendingConfirmation)
            }
        }

    @Test
    fun theLinkIsSentOnceWhileOnItsWay() =
        runTest {
            val gate = CompletableDeferred<Unit>()
            var sent = 0
            val slow =
                object : ProfileRepository by repository {
                    override suspend fun sendEmailConfirmation() {
                        sent++
                        gate.await()
                    }
                }
            val (slowModel, _) = model(profiles = slow)

            slowModel.onConfirmEmail()
            slowModel.onConfirmEmail()

            assertTrue(slowModel.state().progress.sendingConfirmation)
            assertEquals(1, sent)
            gate.complete(Unit)
            assertFalse(slowModel.state().progress.sendingConfirmation)
        }

    @Test
    fun nothingIsSentWithoutAnAddressWaiting() =
        runTest {
            repository.state.value = LoadState.Content(original.copy(pendingEmail = null), Instant.parse("2026-12-16T09:00:00Z"))
            val (model, _) = model()

            model.onConfirmEmail()

            assertEquals(0, repository.confirmations)
        }

    private fun conflict(type: String) =
        ApiProblemException(ApiProblem(type = "/problems/$type", title = type, status = 409), Headers.Empty)

    private suspend fun TestScope.noticeAfterConfirming(failure: Exception): ProfileNotice {
        val (model, _) = model()
        repository.failure = failure
        var notice: ProfileNotice? = null
        model.notices.test {
            model.onConfirmEmail()
            notice = awaitItem()
            assertFalse(model.state().progress.sendingConfirmation)
        }
        return checkNotNull(notice)
    }

    @Test
    fun noMailServerSaysTheAddressCantBeConfirmedYetAndLoadsAgain() =
        runTest {
            assertEquals(ProfileNotice.EmailNotSet("anna@new.example"), noticeAfterConfirming(conflict("email-not-set")))
            assertEquals(1, repository.refreshes)
        }

    @Test
    fun aLinkTheMailServerRefusedSaysSo() =
        runTest {
            assertEquals(
                ProfileNotice.EmailSendingFailed("anna@new.example"),
                noticeAfterConfirming(conflict("email-sending-failed")),
            )
        }

    @Test
    fun tooManyLinksSaysToWait() =
        runTest {
            assertEquals(ProfileNotice.EmailRateLimited, noticeAfterConfirming(conflict("rate-limited")))
        }

    @Test
    fun anyOtherFailedLinkIsAFailedSave() =
        runTest {
            assertEquals(ProfileNotice.SaveFailed, noticeAfterConfirming(RuntimeException("offline")))
            assertEquals(0, repository.refreshes)
        }

    @Test
    fun anAddressNoLongerWaitingLoadsTheProfileAgainQuietly() =
        runTest {
            val (model, _) = model()
            repository.failure = conflict("no-pending-email")
            model.notices.test {
                model.onConfirmEmail()

                expectNoEvents()
                assertEquals(1, repository.refreshes)
                assertFalse(model.state().progress.sendingConfirmation)
            }
        }

    @Test
    fun signingOutAsksAndCountsWhatWasNotSent() =
        runTest {
            val (model, fixture) = model(listOf(QueuedChangesCounter { 2 }, QueuedChangesCounter { 1 }))

            model.onSignOut()

            assertEquals(SignOutQuestion(unsentChanges = 3), model.state().signOut)
            assertIs<SessionState.SignedIn>(fixture.auth.session.value)

            model.onConfirmSignOut()

            fixture.auth.session.first { it is SessionState.SignedOut }
        }

    @Test
    fun cancellingTheSignOutKeepsTheSession() =
        runTest {
            val (model, fixture) = model()
            model.onSignOut()
            assertEquals(SignOutQuestion(unsentChanges = 0), model.state().signOut)

            model.onCancelSignOut()

            assertNull(model.state().signOut)
            assertIs<SessionState.SignedIn>(fixture.auth.session.value)
        }

    @Test
    fun deletingTheAccountEndsTheSessionOnceConfirmed() =
        runTest {
            val (model, fixture) = model()

            unconfirmed = RecentSignInResult.Cancelled
            model.onDeleteAccount()
            assertEquals(0, repository.deletions)
            assertIs<SessionState.SignedIn>(fixture.auth.session.value)

            unconfirmed = null
            model.onDeleteAccount()
            fixture.auth.session.first { it is SessionState.SignedOut }
            assertEquals(1, repository.deletions)
        }

    @Test
    fun theLastAdminStaysAndIsToldWhy() =
        runTest {
            val (model, fixture) = model()
            repository.failure = conflict("last-admin")
            model.notices.test {
                model.onDeleteAccount()

                assertEquals(ProfileNotice.LastAdmin, awaitItem())
                assertIs<SessionState.SignedIn>(fixture.auth.session.value)
                assertFalse(model.state().progress.deletingAccount)
            }
        }

    @Test
    fun refreshingLoadsTheProfileAgain() =
        runTest {
            val (model, _) = model()

            model.refresh()

            assertEquals(1, repository.refreshes)
        }
}
