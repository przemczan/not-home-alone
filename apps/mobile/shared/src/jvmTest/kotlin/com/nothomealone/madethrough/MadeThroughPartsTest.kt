package com.nothomealone.madethrough

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.runComposeUiTest
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.ui.components.RowMark
import kotlin.test.Test
import kotlin.test.assertEquals

/** The words of what made an item, as its row's mark speaks them. */
@OptIn(ExperimentalTestApi::class)
class MadeThroughPartsTest {
    private val members = listOf(Member("m1", "Anna Nowak", "teal", avatarUrl = null, state = MemberState.Active))
    private val claude = ThroughConnection("c1", "Claude", memberId = "m1")
    private val homeAssistant = ThroughConnection("c2", "Home Assistant", memberId = null)

    @Test
    fun theMarkNamesWhoMadeTheItemLast() =
        runComposeUiTest {
            val marks = mutableMapOf<String, RowMark?>()
            setContent {
                marks["assistant"] = madeThroughMark(MadeThrough(added = claude), members)
                marks["app"] = madeThroughMark(MadeThrough(added = homeAssistant), emptyList())
                marks["changed since"] = madeThroughMark(MadeThrough(added = homeAssistant, changed = claude), members)
                marks["member gone"] = madeThroughMark(MadeThrough(added = claude.copy(memberId = "m9")), members)
                marks["members not loaded"] = madeThroughMark(MadeThrough(added = claude), emptyList())
                marks["directly"] = madeThroughMark(MadeThrough.Directly, members)
            }
            waitForIdle()

            assertEquals(
                mapOf(
                    "assistant" to "Added by Anna through Claude",
                    "app" to "Added by Home Assistant",
                    "changed since" to "Changed by Anna through Claude",
                    "member gone" to "Added by someone no longer in the family through Claude",
                    "members not loaded" to null,
                    "directly" to null,
                ),
                marks.mapValues { it.value?.label },
            )
        }
}
