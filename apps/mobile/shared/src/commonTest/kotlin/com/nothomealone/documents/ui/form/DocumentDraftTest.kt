package com.nothomealone.documents.ui.form

import com.nothomealone.documents.data.DocumentCategory
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class DocumentDraftTest {
    private val started = DocumentDraft("Car inspection", DocumentCategory.Car, LocalDate(2027, 1, 3), "Polna Street")

    @Test
    fun overADocumentSavedMeanwhileOnlyTheMembersOwnChangesStay() {
        val mine = started.copy(note = "Bring cash")
        val saved = started.copy(title = "Inspection", expiresOn = null, note = "Booked")

        assertEquals(saved.copy(note = "Bring cash"), mine.rebased(started, saved))
    }

    @Test
    fun spacesAroundTheTextChangeNothingAndAreNotSent() {
        val spaced = started.copy(title = " Car inspection ", note = "Polna Street\n")

        assertTrue(spaced.isSameAs(started))
        assertEquals(started.toContent(listOf("f1")), spaced.toContent(listOf("f1")))
    }
}
