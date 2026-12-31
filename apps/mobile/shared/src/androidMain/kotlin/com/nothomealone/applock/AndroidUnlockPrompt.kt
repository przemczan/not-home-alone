package com.nothomealone.applock

import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.biometric.AuthenticationRequest.Biometric.Fallback
import androidx.biometric.AuthenticationRequest.Companion.biometricRequest
import androidx.biometric.AuthenticationResult
import androidx.biometric.AuthenticationResultLauncher
import androidx.biometric.BiometricPrompt
import androidx.biometric.registerForAuthenticationResult
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.nothomealone.platform.ShownActivity
import kotlinx.coroutines.CancellableContinuation
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlin.coroutines.resume

/**
 * Android's own prompt, for a fingerprint or face the phone accepts or its screen lock. It takes the weaker class of
 * biometrics, as the stronger one can't fall back to the screen lock on Android 9 and 10
 * (docs/mobile-app/decisions/0043). An open prompt outlives the activity being made again for a new configuration.
 */
class AndroidUnlockPrompt(
    private val context: Context,
    private val shownActivity: ShownActivity,
) : UnlockPrompt {
    private var launcher: AuthenticationResultLauncher? = null
    private var waiting: CancellableContinuation<UnlockResult>? = null

    override val openScreenLockSettings: () -> Unit = ::openSettings

    /** MainActivity calls this in onCreate: the prompt shows over it, and answers to the one attached last. */
    fun attach(activity: ComponentActivity) {
        val attached = activity.registerForAuthenticationResult { answer(it.toUnlockResult()) }
        launcher = attached
        activity.lifecycle.addObserver(
            LifecycleEventObserver { _, event ->
                if (event != Lifecycle.Event.ON_DESTROY || launcher !== attached) return@LifecycleEventObserver
                launcher = null
                // Closed for good, the activity takes the prompt along, and no answer comes.
                if (!activity.isChangingConfigurations) answer(UnlockResult.Cancelled)
            },
        )
    }

    override fun hasScreenLock(): Boolean = context.getSystemService(KeyguardManager::class.java).isDeviceSecure

    override suspend fun ask(title: String): UnlockResult =
        withContext(Dispatchers.Main.immediate) {
            val prompt = launcher ?: return@withContext UnlockResult.Cancelled
            suspendCancellableCoroutine { continuation ->
                waiting = continuation
                continuation.invokeOnCancellation { prompt.cancel() }
                prompt.launch(biometricRequest(title, Fallback.DeviceCredential) { setIsConfirmationRequired(false) })
            }
        }

    private fun answer(result: UnlockResult) {
        waiting?.takeIf { it.isActive }?.resume(result)
        waiting = null
    }

    private fun openSettings() {
        val activity = shownActivity.current ?: return
        try {
            activity.startActivity(Intent(Settings.ACTION_SECURITY_SETTINGS))
        } catch (_: ActivityNotFoundException) {
            activity.startActivity(Intent(Settings.ACTION_SETTINGS))
        }
    }
}

private fun AuthenticationResult.toUnlockResult(): UnlockResult =
    when (this) {
        is AuthenticationResult.Success -> {
            UnlockResult.Unlocked
        }

        is AuthenticationResult.Error -> {
            when (errorCode) {
                BiometricPrompt.ERROR_USER_CANCELED,
                BiometricPrompt.ERROR_CANCELED,
                BiometricPrompt.ERROR_NEGATIVE_BUTTON,
                -> UnlockResult.Cancelled

                BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL -> UnlockResult.NoScreenLock

                else -> UnlockResult.Failed
            }
        }

        is AuthenticationResult.CustomFallbackSelected -> {
            UnlockResult.Cancelled
        }
    }
