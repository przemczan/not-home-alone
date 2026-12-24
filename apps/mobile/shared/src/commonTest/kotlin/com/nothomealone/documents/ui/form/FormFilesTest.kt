package com.nothomealone.documents.ui.form

import com.nothomealone.documents.data.DocumentFile
import com.nothomealone.files.upload.Upload
import com.nothomealone.files.upload.UploadFailure
import com.nothomealone.files.upload.UploadState
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class FormFilesTest {
    private val stored = listOf(file("a"), file("b"))
    private val order = formFileOrderOf(stored)

    @Test
    fun picksComeLastUntilMovedAndAreSavedInTheOrderShown() {
        val uploads = listOf(upload("u1", UploadState.Uploaded("s1")))
        val shown = order.with(uploads).files

        assertEquals(listOf("a", "b", "s1"), order.with(uploads).fileIds)
        assertEquals(listOf("s1", "a", "b"), order.moved(shown, "u1", to = 0).with(uploads).fileIds)
    }

    @Test
    fun aRemovedFileIsCountedUntilItIsKeptAfterAll() {
        val removed = order.removed("a")

        assertEquals(listOf("b"), removed.with(emptyList()).fileIds)
        assertEquals(1, removed.with(emptyList()).removedCount)
        assertTrue(removed.with(emptyList()).changed)
        assertEquals(listOf("a", "b"), removed.kept("a").with(emptyList()).fileIds)
    }

    @Test
    fun theFormWaitsForEveryPickButOneTooLargeToStore() {
        val tooLarge = upload("u1", UploadState.Failed(UploadFailure.TooLarge(null)))
        val sending = upload("u2", UploadState.Uploading(10))

        assertTrue(order.with(listOf(tooLarge)).ready)
        assertEquals(2, order.with(listOf(tooLarge)).count)
        assertFalse(order.with(listOf(tooLarge, sending)).ready)
    }

    @Test
    fun aFileTheServerCannotReadKeepsItsNameInItsPlaceAndIsNotSaved() {
        val upload = upload("u1", UploadState.Uploaded("s1"))
        val shown = order.with(listOf(upload))
        val refused = order.refused(shown.files, shown.uploadOf("s1")!!).with(emptyList())

        assertEquals(FormFile.Refused("u1", "u1.jpg"), refused.files.last())
        assertEquals(listOf("a", "b"), refused.fileIds)
    }

    @Test
    fun filesLeftAloneFollowADocumentSavedMeanwhile() {
        val saved = listOf(file("c"), file("a"))
        val shown = order.with(emptyList()).files

        assertEquals(listOf("c", "a"), order.rebased(shown, stored, saved).with(emptyList()).fileIds)
    }

    @Test
    fun filesTheMemberChangedKeepTheirOrderAndTakeInThoseAddedMeanwhile() {
        val moved = order.moved(order.with(emptyList()).files, "b", to = 0)
        val saved = listOf(file("c"), file("b"))

        assertEquals(listOf("b", "c"), moved.rebased(moved.with(emptyList()).files, stored, saved).with(emptyList()).fileIds)
    }

    private fun file(id: String) = DocumentFile(id, "$id.pdf", "application/pdf", 1, "/files/$id", null, null, null, null)

    private fun upload(
        id: String,
        state: UploadState,
    ) = Upload(id, "document-form/1", "$id.jpg", "image/jpeg", 1, state, "/nowhere/$id")
}
