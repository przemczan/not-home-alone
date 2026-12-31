package com.nothomealone.shell.signout

import androidx.compose.runtime.Composable
import com.nothomealone.applock.LocalAppLockState
import com.nothomealone.auth.AuthRepository
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_mobile_sign_out_anyway
import com.nothomealone.resources.accounts_profile_mobile_sign_out_loses_changes
import com.nothomealone.resources.accounts_profile_mobile_sign_out_text
import com.nothomealone.resources.accounts_profile_mobile_sign_out_title
import com.nothomealone.resources.common_sign_out
import com.nothomealone.resources.common_sign_out_confirm_unsent_changes_will_be_lost
import com.nothomealone.resources.mobile_app_lock_sign_out_text
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.questionPanel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** "Sign out on this phone?", with how many changes wait to be sent, which signing out loses. */
data class SignOutQuestion(
    val unsentChanges: Int,
    val signingOut: Boolean = false,
)

/** Signs this phone out once the member said yes, for the ViewModel of a screen that offers it; [scope] is that ViewModel's. */
class SignOutPrompt(
    private val authRepository: AuthRepository,
    private val scope: CoroutineScope,
) {
    private val asked = MutableStateFlow<SignOutQuestion?>(null)

    /** Null while it isn't asked. */
    val question: StateFlow<SignOutQuestion?> = asked.asStateFlow()

    /** Asks, and says how many changes wait to be sent and would be lost. */
    fun ask() {
        scope.launch { asked.value = SignOutQuestion(authRepository.queuedChanges()) }
    }

    fun confirm() {
        asked.update { it?.copy(signingOut = true) }
        scope.launch {
            try {
                authRepository.signOut()
            } finally {
                asked.value = null
            }
        }
    }

    /** The question stays while the phone signs out: leaving the screen then would stop it halfway. */
    fun cancel() {
        asked.update { if (it?.signingOut == true) it else null }
    }
}

/** The [question] in the dock, in red, as signing out can lose changes. */
@Composable
internal fun signOutPanel(
    question: SignOutQuestion,
    onConfirm: () -> Unit,
    onCancel: () -> Unit,
): DockPanel {
    val unsent = question.unsentChanges
    return questionPanel(
        key = "sign-out",
        title =
            if (unsent > 0) {
                pluralStringResource(Res.plurals.accounts_profile_mobile_sign_out_loses_changes, unsent, unsent)
            } else {
                stringResource(Res.string.accounts_profile_mobile_sign_out_title)
            },
        text =
            if (unsent > 0) {
                pluralStringResource(Res.plurals.common_sign_out_confirm_unsent_changes_will_be_lost, unsent, unsent)
            } else {
                val switchesLockOff = LocalAppLockState.current.value.isOn
                stringResource(
                    if (switchesLockOff) Res.string.mobile_app_lock_sign_out_text else Res.string.accounts_profile_mobile_sign_out_text,
                )
            },
        act = stringResource(if (unsent > 0) Res.string.accounts_profile_mobile_sign_out_anyway else Res.string.common_sign_out),
        onAct = onConfirm,
        onClose = onCancel,
        busy = question.signingOut,
    )
}
