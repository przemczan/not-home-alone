package com.nothomealone.repeat

import com.nothomealone.text.resolve
import com.nothomealone.text.weekdayDateText
import kotlinx.coroutines.test.runTest
import kotlinx.datetime.DayOfWeek.MONDAY
import kotlinx.datetime.DayOfWeek.THURSDAY
import kotlinx.datetime.DayOfWeek.WEDNESDAY
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.getSystemResourceEnvironment
import java.util.Locale
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals

class RepeatSummaryTest {
    private val systemLocale = Locale.getDefault()

    @AfterTest
    fun restoreTheLocale() {
        Locale.setDefault(systemLocale)
    }

    /** [repeat] in words in [language], the resources read as AppLanguageEnvironment reads them: by the default locale. */
    private suspend fun summaryIn(
        language: String,
        repeat: Repeat,
    ): String {
        Locale.setDefault(Locale.forLanguageTag(language))
        return repeatSummary(repeat).resolve(getSystemResourceEnvironment())
    }

    private val never = RepeatEnd.Never

    @Test
    fun itSaysTheRuleInEnglish() =
        runTest {
            mapOf(
                Repeat.Daily(1, never) to "Every day",
                Repeat.Daily(3, never) to "Every 3 days",
                Repeat.Weekly(1, setOf(WEDNESDAY), never) to "Every week on Wed",
                Repeat.Weekly(2, setOf(THURSDAY, MONDAY), RepeatEnd.On(LocalDate(2026, 12, 31))) to
                    "Every 2 weeks on Mon, Thu until 31 Dec 2026",
                Repeat.Monthly(1, 15, never) to "Every month on day 15",
                Repeat.Monthly(2, 31, RepeatEnd.After(5)) to "Every 2 months on day 31, 5 times",
                Repeat.Yearly(1, RepeatEnd.After(1)) to "Every year, once",
            ).forEach { (repeat, expected) -> assertEquals(expected, summaryIn("en", repeat), "$repeat") }
        }

    @Test
    fun itSaysTheRuleInPolishWithItsPluralForms() =
        runTest {
            mapOf(
                Repeat.Daily(1, RepeatEnd.After(1)) to "Codziennie, 1 raz",
                Repeat.Daily(2, never) to "Co 2 dni",
                Repeat.Monthly(5, 1, never) to "Co 5 miesięcy, 1. dnia",
                Repeat.Yearly(22, RepeatEnd.After(3)) to "Co 22 lata, 3 razy",
                Repeat.Yearly(1, RepeatEnd.After(12)) to "Co roku, 12 razy",
                Repeat.Weekly(5, setOf(THURSDAY, MONDAY), RepeatEnd.On(LocalDate(2026, 12, 31))) to
                    "Co 5 tygodni: pon., czw. do 31 gru 2026",
            ).forEach { (repeat, expected) -> assertEquals(expected, summaryIn("pl", repeat), "$repeat") }
        }

    @Test
    fun aDateFieldNamesTheWeekday() =
        runTest {
            Locale.setDefault(Locale.forLanguageTag("pl"))
            assertEquals("czw. 17 gru 2026", weekdayDateText(LocalDate(2026, 12, 17)).resolve(getSystemResourceEnvironment()))
        }
}
