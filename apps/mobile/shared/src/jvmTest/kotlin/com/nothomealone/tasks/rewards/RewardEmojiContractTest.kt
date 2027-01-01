package com.nothomealone.tasks.rewards

import com.nothomealone.tasks.rewards.ui.rewardEmoji
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.fail

/**
 * The app offers exactly the emoji of packages/contracts/src/rewards/reward-emoji.ts, in its order, as the server refuses
 * any other. (shared/build.gradle.kts makes the contract the tests' input, so a change there runs it.)
 */
class RewardEmojiContractTest {
    private val repository: File =
        generateSequence(File("").absoluteFile) { it.parentFile }.firstOrNull { File(it, "pnpm-workspace.yaml").exists() }
            ?: fail("The repository's root, with pnpm-workspace.yaml, isn't above ${File("").absolutePath}")

    @Test
    fun offersTheContractsEmojiByTheSameNames() {
        val contract = File(repository, "packages/contracts/src/rewards/reward-emoji.ts").readText()
        val inContract =
            ENTRY
                .findAll(contract)
                .map { it.destructured }
                .map { (emoji, name) -> emoji to "rewards_emoji_names_${name.replace('-', '_')}" }
                .toList()

        assertEquals(inContract, rewardEmoji.map { it.emoji to it.name.key })
    }

    private companion object {
        /** One of the set, as Prettier writes it. */
        val ENTRY = Regex("""\{ emoji: "(.+)", name: "(.+)" }""")
    }
}
