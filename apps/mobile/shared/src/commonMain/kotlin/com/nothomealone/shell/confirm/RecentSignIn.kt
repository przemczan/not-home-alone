package com.nothomealone.shell.confirm

import com.nothomealone.api.models.ConfirmSignInRequest
import com.nothomealone.api.models.GetOwnSignInMethods200ResponseMethodsInnerOneOf
import com.nothomealone.api.models.GetOwnSignInMethods200ResponseMethodsInnerOneOf1
import com.nothomealone.api.models.GetOwnSignInMethods200ResponseMethodsInnerOneOf2
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.passkeys.NativePasskeyResult
import com.nothomealone.auth.passkeys.NativePasskeys
import com.nothomealone.auth.passkeys.PasskeysApi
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
 *     when (recentSignIn.run("/members/${member.id}", ConfirmedAct.ManagingMembers) { repository.makeAdmin(member.id) }) {
 *         is RecentSignInResult.Done -> showMadeAdmin()
 *         RecentSignInResult.Cancelled -> Unit // The screen stays as it was.
 *         RecentSignInResult.HandedOff -> Unit // The member goes on on the web; the screen reloads when back.
 *     }
 * }
 * ```
 *
 * The member confirms with their password, or with a passkey through the phone's prompt when the server
 * trusts the app's passkeys ([NativePasskeys]); otherwise the web confirms for them. [run]'s webPath is the
 * web page where the member makes the same change, which "Continue on the web" opens, as does a passkey
 * that can't work in the app; its act is what the member is doing, which the question says. The write's
 * other failures reach the caller as they were.
 *
 * The prompt is drawn once, by [ConfirmItsYouHost] in the signed-in shell, from [prompt]; writes waiting at
 * the same time share it, and each makes its write again once the member confirms.
 */
class RecentSignIn(
    private val signedInApi: SignedInApi,
    private val session: StateFlow<SessionState>,
    private val browserLauncher: BrowserLauncher,
    private val nativePasskeys: NativePasskeys,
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
        act: ConfirmedAct?,
        write: suspend () -> T,
    ): RecentSignInResult<T> {
        try {
            return RecentSignInResult.Done(write())
        } catch (problem: ApiProblemException) {
            if (problem.problem.type != ProblemTypes.RECENT_SIGN_IN_REQUIRED) throw problem
        }
        return when (awaitAnswer(webPath, act)) {
            Answer.Confirmed -> RecentSignInResult.Done(write())
            Answer.Cancelled -> RecentSignInResult.Cancelled
            Answer.HandedOff -> RecentSignInResult.HandedOff
        }
    }

    private suspend fun awaitAnswer(
        webPath: String,
        act: ConfirmedAct?,
    ): Answer {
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
                lock.withLock {
                    if (asking === current) shown.value = ConfirmPrompt(ways.hasPassword, ways.otherWays, ways.passkey, act)
                }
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
        val passkey: Boolean,
    )

    /**
     * Whether the member has a password, a passkey the app can use, and another way to confirm on the web: a
     * linked sign-in, or a passkey the app can't use. With no answer, a password is asked, as on the web.
     */
    private suspend fun signInWays(): Ways =
        try {
            val methods =
                signedInApi
                    .api()
                    .getOwnSignInMethods()
                    .body()
                    .methods
                    .map { it.actualInstance }
            val hasPasskey = methods.any { it is GetOwnSignInMethods200ResponseMethodsInnerOneOf1 }
            val passkey = hasPasskey && nativePasskeys.isOffered
            val linked = methods.any { it is GetOwnSignInMethods200ResponseMethodsInnerOneOf2 && it.link.providerEnabled }
            Ways(
                hasPassword = methods.any { it is GetOwnSignInMethods200ResponseMethodsInnerOneOf },
                otherWays = linked || (hasPasskey && !passkey),
                passkey = passkey,
            )
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            Ways(hasPassword = true, otherWays = false, passkey = false)
        }

    /**
     * Sends the [password]: right, the waiting writes are made again and the sheet closes; wrong, empty or
     * refused, the sheet stays with its error. An empty one asks nothing of the server.
     */
    suspend fun confirm(password: String) {
        val current = shown.value ?: return
        if (current.confirming != null) return
        val answering = lock.withLock { asking } ?: return
        if (password.isEmpty()) {
            shown.value = current.copy(error = ConfirmError.PasswordRequired)
            return
        }
        shown.value = current.copy(confirming = ConfirmWay.Password, error = null)
        val error =
            try {
                // The app session is renewed under the token the app already holds, so the answer is left unread.
                signedInApi.api().confirmSignIn(ConfirmSignInRequest(password))
                null
            } catch (cancelled: CancellationException) {
                shown.update { it?.copy(confirming = null) }
                throw cancelled
            } catch (problem: ApiProblemException) {
                refusal(problem, ConfirmError.WrongPassword)
            } catch (_: Exception) {
                ConfirmError.Unreachable
            }
        // Cancelled meanwhile, the answer is no longer this prompt's: a later prompt isn't answered by it.
        lock.withLock {
            if (asking !== answering) return
            if (error == null) finish(Answer.Confirmed) else shown.update { it?.copy(confirming = null, error = error) }
        }
    }

    /**
     * "Use a passkey": the phone's prompt offers the member's passkeys and the server checks the one they
     * pick. Taken, the waiting writes are made again and the sheet closes; the prompt closed, the sheet stays
     * as it was; refused, it stays with its error. A passkey that can't work in the app hands off to the web,
     * as "Continue on the web" does.
     */
    suspend fun confirmWithPasskey() {
        val current = shown.value ?: return
        if (current.confirming != null || !current.passkey) return
        val answering = lock.withLock { asking } ?: return
        shown.value = current.copy(confirming = ConfirmWay.Passkey, error = null)
        var error: ConfirmError? = null
        val ended =
            try {
                val passkeys = signedInApi.api { origin, client -> PasskeysApi(origin, client) }
                // As with the password, the answer is left unread.
                nativePasskeys.get(start = { passkeys.confirmRequestOptions() }, finish = { passkeys.confirmSignInWithPasskey(it) })
            } catch (cancelled: CancellationException) {
                shown.update { it?.copy(confirming = null) }
                throw cancelled
            } catch (problem: ApiProblemException) {
                error = refusal(problem, ConfirmError.PasskeyFailed)
                null
            } catch (_: Exception) {
                error = ConfirmError.Unreachable
                null
            }
        lock.withLock {
            if (asking !== answering) return
            when (ended) {
                is NativePasskeyResult.Done -> finish(Answer.Confirmed)
                NativePasskeyResult.HandOff -> handOff(answering)
                NativePasskeyResult.Cancelled, null -> shown.update { it?.copy(confirming = null, error = error) }
            }
        }
    }

    /** The error a refused confirmation shows: [refused] for a wrong password or passkey. */
    private fun refusal(
        problem: ApiProblemException,
        refused: ConfirmError,
    ): ConfirmError =
        when (problem.problem.type) {
            ProblemTypes.SIGN_IN_FAILED -> refused
            RATE_LIMITED -> ConfirmError.RateLimited
            BUSY -> ConfirmError.Busy
            else -> ConfirmError.Failed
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
        lock.withLock { handOff(asking ?: return) }
    }

    // Called holding the lock.
    private fun handOff(current: Asking) {
        (session.value as? SessionState.SignedIn)?.let { browserLauncher.openInTab(it.server.origin + current.webPath) }
        finish(Answer.HandedOff)
    }

    /**
     * The cross, Back or a swipe down: the waiting writes are dropped. Only a prompt the member sees is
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

/**
 * The sheet's state: 13.6 asks for the password, 13.7 has a member without one use their passkey or sends
 * them to the web.
 */
data class ConfirmPrompt(
    val hasPassword: Boolean,
    /**
     * A way the web can confirm and the app can't: a linked sign-in, or a passkey when [passkey] is false.
     * 13.6 offers "Confirm on the web instead", and 13.7 with [passkey] "Continue on the web".
     */
    val otherWays: Boolean,
    /** The member has a passkey and the server trusts the app's passkeys: the sheet offers "Use a passkey". */
    val passkey: Boolean = false,
    /** What the member is doing, by the first of the writes that wait; null when it isn't known. */
    val act: ConfirmedAct? = null,
    /** The way being checked, whose button shows it's busy while the others wait; null while none is. */
    val confirming: ConfirmWay? = null,
    val error: ConfirmError? = null,
)

/** How the member confirms in the app. */
enum class ConfirmWay { Password, Passkey }

enum class ConfirmError {
    PasswordRequired,
    WrongPassword,

    /** The server refused the passkey: "That passkey wasn't accepted. Try again, or use another way." */
    PasskeyFailed,

    /** Too many tries: "Too many attempts. Wait a minute and try again." */
    RateLimited,

    /** The server is too busy to check a password or passkey now: "The server is busy. Try again in a moment." */
    Busy,

    /** The server couldn't be reached. */
    Unreachable,

    /** Any other refusal. */
    Failed,
}
