package com.nothomealone.applock

import kotlinx.cinterop.BetaInteropApi
import kotlinx.cinterop.ExperimentalForeignApi
import kotlinx.cinterop.ObjCObjectVar
import kotlinx.cinterop.alloc
import kotlinx.cinterop.memScoped
import kotlinx.cinterop.ptr
import kotlinx.cinterop.value
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import platform.Foundation.NSError
import platform.LocalAuthentication.LAContext
import platform.LocalAuthentication.LAErrorAppCancel
import platform.LocalAuthentication.LAErrorPasscodeNotSet
import platform.LocalAuthentication.LAErrorSystemCancel
import platform.LocalAuthentication.LAErrorUserCancel
import platform.LocalAuthentication.LAPolicyDeviceOwnerAuthentication
import kotlin.coroutines.resume

/**
 * iOS's own prompt: Face ID or Touch ID, and the iPhone's passcode when they fail or the member doesn't let the app use
 * them (docs/mobile-app/decisions/0043). iOS lets no app open the settings where a passcode is set.
 */
internal class IosUnlockPrompt : UnlockPrompt {
    override val mayNameApp: Boolean = false

    @OptIn(ExperimentalForeignApi::class, BetaInteropApi::class)
    override fun hasScreenLock(): Boolean =
        memScoped {
            val error = alloc<ObjCObjectVar<NSError?>>()
            LAContext().canEvaluatePolicy(LAPolicyDeviceOwnerAuthentication, error.ptr) || error.value?.code != LAErrorPasscodeNotSet
        }

    override suspend fun ask(title: String): UnlockResult =
        withContext(Dispatchers.Main.immediate) {
            suspendCancellableCoroutine { continuation ->
                // A new one each time: a context that unlocked once answers for a while without asking.
                val context = LAContext()
                continuation.invokeOnCancellation { context.invalidate() }
                // Answers on a thread of its own; the coroutine goes on in the main one.
                context.evaluatePolicy(LAPolicyDeviceOwnerAuthentication, localizedReason = title) { unlocked, error ->
                    if (continuation.isActive) continuation.resume(if (unlocked) UnlockResult.Unlocked else error.toUnlockResult())
                }
            }
        }
}

private fun NSError?.toUnlockResult(): UnlockResult =
    when (this?.code) {
        LAErrorUserCancel, LAErrorSystemCancel, LAErrorAppCancel -> UnlockResult.Cancelled
        LAErrorPasscodeNotSet -> UnlockResult.NoScreenLock
        else -> UnlockResult.Failed
    }
