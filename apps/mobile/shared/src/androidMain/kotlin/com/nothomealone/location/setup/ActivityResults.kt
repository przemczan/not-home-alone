package com.nothomealone.location.setup

import android.content.ActivityNotFoundException
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContract
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume

/**
 * Launches [contract] with [input] from this activity, as Android's dialogs and settings pages for the setup's steps
 * are, and returns once the member is back in the app: true then, false when no activity on the phone takes it.
 * It registers on the activity's registry for this one result, as the notification permission does, so a screen
 * needn't hold a launcher for each step.
 */
internal suspend fun <I, O> ComponentActivity.launchAndWait(
    contract: ActivityResultContract<I, O>,
    input: I,
): Boolean =
    withContext(Dispatchers.Main.immediate) {
        suspendCancellableCoroutine { answer ->
            lateinit var launcher: ActivityResultLauncher<I>
            launcher =
                activityResultRegistry.register(REQUEST_KEY, contract) {
                    launcher.unregister()
                    if (answer.isActive) answer.resume(true)
                }
            answer.invokeOnCancellation { launcher.unregister() }
            try {
                launcher.launch(input)
            } catch (_: ActivityNotFoundException) {
                launcher.unregister()
                answer.resume(false)
            }
        }
    }

private const val REQUEST_KEY = "com.nothomealone.location.setup"
