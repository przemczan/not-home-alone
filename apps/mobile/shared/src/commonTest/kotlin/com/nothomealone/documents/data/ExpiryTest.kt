package com.nothomealone.documents.data

import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

class ExpiryTest {
    private val today = LocalDate(2026, 12, 22)

    @Test
    fun aDocumentExpiresSoonFromAMonthBeforeItsDateAndStaysExpiredForAMonthAfterIt() {
        val states =
            mapOf(
                null to ExpiryState.NoDate,
                LocalDate(2027, 1, 23) to ExpiryState.Later,
                LocalDate(2027, 1, 22) to ExpiryState.Soon,
                today to ExpiryState.Soon,
                LocalDate(2026, 12, 21) to ExpiryState.Expired,
                LocalDate(2026, 11, 22) to ExpiryState.Expired,
                LocalDate(2026, 11, 21) to ExpiryState.LongExpired,
            )

        assertEquals(states, states.mapValues { (expiresOn, _) -> expiryStateOf(expiresOn, today) })
    }

    @Test
    fun aMonthBeforeADayTheEarlierMonthLacksIsThatMonthsLastDay() {
        assertEquals(ExpiryState.Soon, expiryStateOf(LocalDate(2027, 3, 31), LocalDate(2027, 2, 28)))
        assertEquals(ExpiryState.Later, expiryStateOf(LocalDate(2027, 3, 31), LocalDate(2027, 2, 27)))
    }

    @Test
    fun groupsComeInTheListsOrderWithTheJustExpiredAmongThoseExpiringSoon() {
        val expired = document("expired", LocalDate(2026, 12, 18))
        val soon = document("soon", LocalDate(2027, 1, 3))
        val none = document("none", null)
        val old = document("old", LocalDate(2026, 5, 2))

        val groups = groupByExpiry(listOf(expired, soon, none, old), today)

        assertEquals(
            listOf(
                ExpiryGroup.Soon to listOf(expired, soon),
                ExpiryGroup.NoDate to listOf(none),
                ExpiryGroup.LongExpired to listOf(old),
            ),
            groups.toList(),
        )
    }

    private fun document(
        id: String,
        expiresOn: LocalDate?,
    ) = DocumentSummary(id, "anna", id, DocumentCategory.Other, expiresOn, DocumentSharing.Private, emptyList())
}
