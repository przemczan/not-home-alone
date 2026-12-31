package com.nothomealone.applock

import kotlinx.coroutines.CompletableDeferred

/** A system prompt that gives [answer] at once, or stays open until [waitFor] has one. */
class FakeUnlockPrompt : UnlockPrompt {
    var answer = UnlockResult.Unlocked
    var waitFor: CompletableDeferred<UnlockResult>? = null
    var screenLock = true
    var asked = 0
        private set

    override fun hasScreenLock() = screenLock

    override suspend fun ask(title: String): UnlockResult {
        asked++
        return waitFor?.await() ?: answer
    }
}
