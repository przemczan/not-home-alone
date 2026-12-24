package com.nothomealone.documents.data

import app.cash.turbine.test
import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.testApiClient
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.data.cache.isNotFound
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue

class ApiDocumentsRepositoryTest {
    private val hidden = MutableStateFlow(false)
    private val repository =
        ApiDocumentsRepository(
            QueryCache(),
            SignedInApi(
                testApiClient { request ->
                    when {
                        request.method == HttpMethod.Put -> {
                            hidden.value = true
                            respond(DOCUMENT, headers = json)
                        }

                        hidden.value -> {
                            respond("""{"type":"/problems/not-found","title":"Not found","status":404}""", HttpStatusCode.NotFound, problem)
                        }

                        else -> {
                            respond(DOCUMENT, headers = json)
                        }
                    }
                },
                MutableStateFlow(
                    SessionState.SignedIn(testServer, SignedInMember("m1", "Anna Nowak", isAdmin = false), Family("Nowakowie")),
                ),
            ),
        )

    @Test
    fun aDocumentsFilesAndEarlierVersionsComeWithWholeUrls() =
        runTest {
            val document = assertIs<LoadState.Content<FamilyDocument>>(repository.document("d1").first { it != LoadState.Loading }).data

            assertEquals(DocumentCategory.SchoolAndWork, document.summary.category)
            assertEquals(LocalDate(2027, 1, 3), document.summary.expiresOn)
            assertEquals(listOf(ReminderChoice.OneWeek, ReminderChoice.OneMonth), document.reminders)
            val (photo, pdf) = document.files
            assertTrue(photo.isPhoto)
            assertEquals("${testServer.origin}/api/v1/documents/files/f1/display", photo.displayUrl)
            assertFalse(pdf.isPhoto)
            assertEquals("${testServer.origin}/api/v1/documents/files/f2", pdf.url)
            assertEquals(LocalDate(2026, 1, 3), document.history.single().expiresOn)
        }

    @Test
    fun anOpenDocumentTheMemberNoLongerSeesIsNotFound() =
        runTest {
            repository.document("d1").test {
                assertEquals(LoadState.Loading, awaitItem())
                assertFalse(awaitItem().isNotFound())

                // A member standing in for a removed owner leaves themselves out: the answer is the last they see of it.
                repository.share("d1", DocumentSharing.Chosen, listOf("m2"))

                assertTrue(awaitItem().isNotFound())
            }
        }

    private companion object {
        val json = headersOf(HttpHeaders.ContentType, "application/json")
        val problem = headersOf(HttpHeaders.ContentType, "application/problem+json")

        const val PDF =
            """{"id":"f2","name":"card.pdf","mediaType":"application/pdf","size":640,"addedBy":"m1",
            "downloadUrl":"/api/v1/documents/files/f2","thumbnailUrl":null,"displayUrl":null,"width":null,"height":null}"""

        const val DOCUMENT =
            """{"id":"d1","ownerId":"m1","title":"School card","category":"school-and-work","expiresOn":"2027-01-03",
            "sharing":"chosen","chosenMemberIds":["m2"],"version":2,"createdAt":"2026-01-01T10:00:00Z",
            "updatedAt":"2026-01-02T10:00:00Z","updatedBy":"m1",
            "actions":{"edit":true,"share":true,"remind":true,"makePrivate":true,"delete":true},
            "note":"","reminders":["1-month","1-week"],"remindedMemberIds":["m2"],
            "files":[{"id":"f1","name":"card.jpg","mediaType":"image/jpeg","size":2400,"addedBy":"m1",
            "downloadUrl":"/api/v1/documents/files/f1","thumbnailUrl":"/api/v1/documents/files/f1/thumbnail",
            "displayUrl":"/api/v1/documents/files/f1/display","width":1200,"height":900},$PDF],
            "history":[{"id":"p1","expiresOn":"2026-01-03","files":[$PDF],"renewedBy":"m2","renewedAt":"2026-01-02T10:00:00Z"}]}"""
    }
}
