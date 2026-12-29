package com.nothomealone.location.phone

import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.data.api.testApiClient
import com.nothomealone.location.LocationStates
import io.ktor.client.engine.mock.MockRequestHandler
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals

class ApiLocationPhoneApiTest {
    private val json = headersOf(HttpHeaders.ContentType, "application/json")

    private fun api(handler: MockRequestHandler): ApiLocationPhoneApi {
        val session = MutableStateFlow<SessionState>(SessionState.SignedIn(testServer, LocationStates.annaSignedIn, Family("Nowakowie")))
        return ApiLocationPhoneApi(SignedInApi(testApiClient(handler = handler), session))
    }

    @Test
    fun aPurposeThisAppDoesNotKnowIsIgnored() =
        runTest {
            val phoneApi = api { respond("""{"sendFor":["connections","tea-time"]}""", headers = json) }

            assertEquals(setOf(PrivatePurpose.Connections), phoneApi.setSendingPhone(PrivatePurpose.entries.toSet()))
        }

    @Test
    fun aServerWithoutPlacesForConnectionsIsAskedAboutOwnRemindersAlone() =
        runTest {
            val phoneApi =
                api { request ->
                    if (request.url.encodedPath.endsWith("/location/sending/phone")) {
                        respond(
                            """{"type":"/problems/not-found","title":"Not found","status":404}""",
                            HttpStatusCode.NotFound,
                            problemJsonHeaders,
                        )
                    } else {
                        respond("""{"sendForOwnReminders":true}""", headers = json)
                    }
                }

            assertEquals(setOf(PrivatePurpose.OwnReminders), phoneApi.setSendingPhone(PrivatePurpose.entries.toSet()))
        }
}
