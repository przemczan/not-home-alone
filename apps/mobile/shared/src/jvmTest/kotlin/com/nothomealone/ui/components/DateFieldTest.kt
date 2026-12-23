package com.nothomealone.ui.components

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.platform.JvmDateTimePickers
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalDate
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class DateFieldTest {
    @AfterTest
    fun forgetThePicks() {
        JvmDateTimePickers.nextDate = null
    }

    private val dueDate = hasContentDescription("Due date") and hasRole(Role.Button)

    @Test
    fun aPickedDateIsShown() =
        runComposeUiTest {
            val picked = mutableListOf<LocalDate>()
            setContent {
                NhaTheme {
                    var date by remember { mutableStateOf(LocalDate(2026, 12, 17)) }
                    DateField(label = "Due date", date = date, onDateChange = {
                        picked += it
                        date = it
                    })
                }
            }
            onNode(dueDate and hasText("Thu 17 Dec 2026")).assertIsDisplayed()

            JvmDateTimePickers.nextDate = LocalDate(2027, 3, 1)
            onNode(dueDate).performClick()

            onNode(dueDate and hasText("Mon 1 Mar 2027")).assertIsDisplayed()
            assertEquals(listOf(LocalDate(2027, 3, 1)), picked)
        }

    @Test
    fun backingOutOfThePickerChangesNothing() =
        runComposeUiTest {
            val picked = mutableListOf<LocalDate>()
            setContent { NhaTheme { DateField(label = "Due date", date = LocalDate(2026, 12, 17), onDateChange = { picked += it }) } }

            onNode(dueDate).performClick()

            assertEquals(emptyList(), picked)
        }

    @Test
    fun aDisabledFieldOpensNoPicker() =
        runComposeUiTest {
            setContent {
                NhaTheme { DateField(label = "Due date", date = LocalDate(2026, 12, 17), onDateChange = {}, enabled = false) }
            }

            onNode(dueDate).assertIsNotEnabled()
        }

    @Test
    fun anErrorIsHeardOnTheField() =
        runComposeUiTest {
            setContent {
                NhaTheme { DateField(label = "Due date", date = LocalDate(2026, 12, 17), onDateChange = {}, error = "Pick a later day") }
            }

            onNode(dueDate and hasError("Pick a later day")).assertIsDisplayed()
        }

    @Test
    fun anEmptyDateShowsItsPlaceholderUntilADateIsPicked() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    var date by remember { mutableStateOf<LocalDate?>(null) }
                    DateField(
                        label = "Due date",
                        date = date,
                        placeholder = "No due date",
                        pickFrom = LocalDate(2026, 12, 17),
                        onDateChange = { date = it },
                    )
                }
            }
            onNode(dueDate and hasText("No due date")).assertIsDisplayed()

            JvmDateTimePickers.nextDate = LocalDate(2026, 12, 24)
            onNode(dueDate).performClick()

            onNode(dueDate and hasText("Thu 24 Dec 2026")).assertIsDisplayed()
        }
}
