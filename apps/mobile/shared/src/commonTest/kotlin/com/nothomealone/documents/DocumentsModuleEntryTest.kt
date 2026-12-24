package com.nothomealone.documents

import com.nothomealone.documents.data.DocumentsQueries
import com.nothomealone.links.AppLink
import com.nothomealone.live.LiveProtocol
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

class DocumentsModuleEntryTest {
    private val documentEvents =
        listOf("created", "changed", "shown", "hidden", "deleted").map { "documents.document-$it" }.toSet()

    @Test
    fun eachLiveEventLoadsAgainWhatItMakesOutOfDate() {
        val everyDocument = setOf(DocumentsQueries.LIST, DocumentsQueries.EXPIRING_SOON, DocumentsQueries.DOCUMENT)
        val platform = listOf(LiveProtocol.MODULE_SWITCHED, LiveProtocol.PERMISSIONS_CHANGED)

        assertEquals(
            documentEvents.associateWith { everyDocument } + platform.associateWith { setOf(DocumentsQueries.ROOT) } +
                mapOf(LiveProtocol.MEMBERS_CHANGED to setOf(DocumentsQueries.MEMBERS)),
            DocumentsModuleEntry.invalidations,
        )
        assertEquals(documentEvents, DocumentsModuleEntry.liveEvents)
    }

    @Test
    fun aRemindersLinkOpensItsDocumentAndAnyOtherLinkTheList() {
        assertEquals(DocumentRoute("d1"), route("/documents/d1"))
        listOf("/documents", "/documents/new", "/documents/d1/history").forEach { assertNull(route(it), it) }
    }

    private fun route(path: String): Any? = DocumentsModuleEntry.routeForLink(assertNotNull(AppLink.parse(path), path))
}
