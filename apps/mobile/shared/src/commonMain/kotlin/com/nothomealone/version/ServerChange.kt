package com.nothomealone.version

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.shell.signout.SignOutQuestion
import com.nothomealone.shell.signout.signOutPanel
import com.nothomealone.ui.components.DockPanel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/**
 * "Change the server" on a version prompt. Signed in, it signs out of this server first, so its token doesn't outlive the
 * change; as that loses the changes not sent yet, it asks before, as any signing out does.
 */
@Stable
class ServerChange(
    private val authRepository: AuthRepository,
    private val versionGate: VersionGate,
    private val scope: CoroutineScope,
) {
    /** Null while it isn't asked. */
    var question by mutableStateOf<SignOutQuestion?>(null)
        private set

    fun start() {
        scope.launch {
            if (authRepository.session.value is SessionState.SignedIn) {
                question = SignOutQuestion(authRepository.queuedChanges())
            } else {
                change()
            }
        }
    }

    fun confirm() {
        question = question?.copy(signingOut = true)
        scope.launch {
            authRepository.signOut()
            change()
        }
    }

    fun cancel() {
        question = null
    }

    private suspend fun change() {
        authRepository.changeServer()
        versionGate.forget()
    }
}

@Composable
fun rememberServerChange(
    authRepository: AuthRepository,
    versionGate: VersionGate,
): ServerChange {
    val scope = rememberCoroutineScope()
    return remember(authRepository, versionGate) { ServerChange(authRepository, versionGate, scope) }
}

/** The question before signing out, in the dock of the version prompt; null while it isn't asked. */
@Composable
internal fun serverChangePanel(change: ServerChange): DockPanel? =
    change.question?.let { signOutPanel(question = it, onConfirm = change::confirm, onCancel = change::cancel) }
