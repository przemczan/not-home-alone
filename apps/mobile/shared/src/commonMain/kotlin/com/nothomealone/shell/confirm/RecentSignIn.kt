package com.nothomealone.shell.confirm

import com.nothomealone.api.models.ConfirmSignInRequest
import com.nothomealone.api.models.GetOwnSignInMethods200ResponseMethodsInnerOneOf
import com.nothomealone.api.models.GetOwnSignInMethods200ResponseMethodsInnerOneOf1
import com.nothomealone.api.models.GetOwnSignInMethods200ResponseMethodsInnerOneOf2
import com.nothomealone.auth.SessionState
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.ProblemTypes
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.platform.BrowserLauncher
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/**
 * Confirm it's you (design 13.6 and 13.7): runs a write the server marks `recentSignIn` (`x-recent-sign-in`
 * in packages/contracts/openapi.json) and, when the member's last sign-in is too old, asks them to confirm
 * it's them, then makes the write again by itself. Every native write marked so goes through [run]: the
 * changes on Sign-in methods, and the admin changes on a member, invitations, Family and Modules, and
 * Install update. A ViewModel wraps the call and reads how it ended:
 *
 * ```kotlin
 * viewModelScope.launch {
 *     when (recentSignIn.run(webPath = "/admin/members/${member.id}") { repository.makeAdmin(member.id) }) {
 *         is RecentSignInResult.Done -> showMadeAdmin()
 *         RecentSignInResult.Cancelled -> Unit // The screen stays as it was.
 *         RecentSignInResult.HandedOff -> Unit // The member goes on on the web; the screen reloads when back.
 *     }
 * }
 * ```
 *
 * [run]'s webPath is the web page where the member makes the same change, which "Continue on the web"
 * opens for a member without a password. The write's other failures reach the caller as they were.
 *
 * The prompt is drawn once, by [ConfirmItsYouHost] in the signed-in shell, from [prompt]; writes waiting at
 * the same time share it, and each makes its write again once the member confirms.
 */
class RecentSignIn(
    private val signedInApi: SignedInApi,
    private val session: StateFlow<SessionState>,
    private val browserLauncher: BrowserLauncher,
) : RecentSignInRunner {
    private val shown = MutableStateFlow<ConfirmPrompt?>(null)

    /** What the sheet shows, or null while no write waits for the member. */
    val prompt: StateFlow<ConfirmPrompt?> = shown.asStateFlow()

    private val lock = Mutex()
    private var asking: Asking? = null

    /** One prompt and the writes waiting for its answer. */
    private class Asking(
        val webPath: String,
    ) {
        val answer = CompletableDeferred<Answer>()
        var waiting = 0
    }

    private enum class Answer { Confirmed, Cancelled, HandedOff }

    /**
     * Makes [write]; if the server wants a recent sign-in first, asks the member to confirm it's them and
     * makes it once more, whose failure then reaches the caller. Answers [RecentSignInResult.Cancelled] or
     * [RecentSignInResult.HandedOff] when the member doesn't confirm here.
     */
    override suspend fun <T> run(
        webPath: String,
        write: suspend () -> T,
    ): RecentSignInResult<T> {
        try {
            return RecentSignInResult.Done(write())
        } catch (problem: ApiProblemException) {
            if (problem.problem.type != ProblemTypes.RECENT_SIGN_IN_REQUIRED) throw problem
        }
        return when (awaitAnswer(webPath)) {
            Answer.Confirmed -> RecentSignInResult.Done(write())
            Answer.Cancelled -> RecentSignInResult.Cancelled
            Answer.HandedOff -> RecentSignInResult.HandedOff
        }
    }

    private suspend fun awaitAnswer(webPath: String): Answer {
        val (current, first) =
            lock.withLock {
                val first = asking == null
                val current = asking ?: Asking(webPath).also { asking = it }
                current.waiting++
                current to first
            }
        try {
            if (first) {
                val ways = signInWays()
                lock.withLock { if (asking === current) shown.value = ConfirmPrompt(ways.hasPassword, ways.otherWays) }
            }
            return current.answer.await()
        } finally {
            // A write whose screen went away stops waiting; once none waits, the sheet closes unanswered. The
            // first going before the sheet showed leaves nobody to show it, so the others are cancelled too.
            withContext(NonCancellable) {
                lock.withLock {
                    current.waiting--
                    val unshown = first && shown.value == null
                    if (asking === current && (current.waiting == 0 || unshown)) finish(Answer.Cancelled)
                }
            }
        }
    }

    private class Ways(
        val hasPassword: Boolean,
        val otherWays: Boolean,
    )

    /** Whether the member has a password, and another way to confirm on the web; with no answer, a password is asked, as on the web. */
    private suspend fun signInWays(): Ways =
        try {
            val methods =
                signedInApi
                    .api()
                    .getOwnSignInMethods()
                    .body()
                    .methods
                    .map { it.actualInstance }
            Ways(
                hasPassword = methods.any { it is GetOwnSignInMethods200ResponseMethodsInnerOneOf },
                otherWays =
                    methods.any {
                        it is GetOwnSignInMethods200ResponseMethodsInnerOneOf1 ||
                            (it is GetOwnSignInMethods200ResponseMethodsInnerOneOf2 && it.link.providerEnabled)
                    },
            )
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            Ways(hasPassword = true, otherWays = false)
        }

    /**
     * Sends the [password]: right, the waiting writes are made again and the sheet closes; wrong, empty or
     * refused, the sheet stays with its error. An empty one asks nothing of the server.
     */
    suspend fun confirm(password: String) {
        val current = shown.value ?: return
        if (current.confirming) return
        val answering = lock.withLock { asking } ?: return
        if (password.isEmpty()) {
            shown.value = current.copy(error = ConfirmError.PasswordRequired)
            return
        }
        shown.value = current.copy(confirming = true, error = null)
        val error =
            try {
                // The app session is renewed under the token the app already holds, so the answer is left unread.
                signedInApi.api().confirmSignIn(ConfirmSignInRequest(password))
                null
            } catch (cancelled: CancellationException) {
                shown.update { it?.copy(confirming = false) }
                throw cancelled
            } catch (problem: ApiProblemException) {
                when (problem.problem.type) {
                    ProblemTypes.SIGN_IN_FAILED -> ConfirmError.WrongPassword
                    RATE_LIMITED -> ConfirmError.RateLimited
                    BUSY -> ConfirmError.Busy
                    else -> ConfirmError.Failed
                }
            } catch (_: Exception) {
                ConfirmError.Unreachable
            }
        // Cancelled meanwhile, the answer is no longer this prompt's: a later prompt isn't answered by it.
        lock.withLock {
            if (asking !== answering) return
            if (error == null) finish(Answer.Confirmed) else shown.update { it?.copy(confirming = false, error = error) }
        }
    }

    /** The member edits the password: an error about the last one goes. */
    fun passwordEdited() {
        shown.update { prompt ->
            if (prompt?.error == ConfirmError.WrongPassword || prompt?.error == ConfirmError.PasswordRequired) {
                prompt.copy(error = null)
            } else {
                prompt
            }
        }
    }

    /** "Continue on the web" or "Confirm on the web instead": the page of the change opens in a Custom Tab. */
    suspend fun continueOnWeb() {
        lock.withLock {
            val current = asking ?: return
            (session.value as? SessionState.SignedIn)?.let { browserLauncher.openInTab(it.server.origin + current.webPath) }
            finish(Answer.HandedOff)
        }
    }

    /**
     * Cancel, Back or a swipe down: the waiting writes are dropped. Only a prompt the member sees is
     * cancelled, so the sheet closing after an earlier answer leaves a write whose prompt is still on its way.
     */
    suspend fun cancel() {
        lock.withLock { if (shown.value != null) finish(Answer.Cancelled) }
    }

    // Called holding the lock.
    private fun finish(answer: Answer) {
        val current = asking ?: return
        asking = null
        shown.value = null
        current.answer.complete(answer)
    }

    private companion object {
        /** packages/contracts/src/problem.ts. */
        const val RATE_LIMITED = "/problems/rate-limited"
        const val BUSY = "/problems/busy"
    }
}

/** The sheet's state: 13.6 asks for the password, 13.7 sends a member without one to the web. */
data class ConfirmPrompt(
    val hasPassword: Boolean,
    /** A passkey or a linked sign-in, which the web can confirm: 13.6 offers "Confirm on the web instead". */
    val otherWays: Boolean,
    val confirming: Boolean = false,
    val error: ConfirmError? = null,
)

enum class ConfirmError {
    PasswordRequired,
    WrongPassword,

    /** Too many tries: "Too many attempts. Wait a minute and try again." */
    RateLimited,

    /** The server is too busy to check a password now: "The server is busy. Try again in a moment." */
    Busy,

    /** The server couldn't be reached. */
    Unreachable,

    /** Any other refusal. */
    Failed,
}
