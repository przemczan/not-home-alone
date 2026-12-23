package com.nothomealone.admin.data

import com.nothomealone.admin.AdminWebPaths
import com.nothomealone.auth.Family
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.passkeys.NativePasskeys
import com.nothomealone.auth.passkeys.PasskeyPrompt
import com.nothomealone.auth.signedInSessionJson
import com.nothomealone.calendar.data.CalendarQueries
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.FieldChange
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.data.upload.TusClient
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersQueries
import com.nothomealone.modules.ModuleQueries
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.profile.Birthday
import com.nothomealone.profile.SignedInFixture
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.settings.signinmethods.data.SsoProviderKind
import com.nothomealone.shell.confirm.ConfirmedAct
import com.nothomealone.shell.confirm.RecentSignIn
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.shell.confirm.RecentSignInRunner
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Instant

/** The admin calls against a mock server, through the real Confirm it's you, which Anna answers when asked. */
@OptIn(ExperimentalCoroutinesApi::class)
class ApiAdminRepositoryTest {
    private val directory = Files.createTempDirectory("api-admin-repository-test")

    @AfterTest
    fun cleanUp() {
        directory.toFile().deleteRecursively()
    }

    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String) = true

            override fun openExternally(url: String) = true
        }

    private lateinit var fixture: SignedInFixture
    private lateinit var queryCache: QueryCache
    private lateinit var recentSignIn: RecentSignIn

    /** Every write but the profile's and the photo's answers `recent-sign-in-required` until Anna confirms. */
    private var confirmNeeded = false
    private var confirmed = false

    /** Each request's answer, by "METHOD path": its status and body, an empty body sent without a type. */
    private val answers = mutableMapOf<String, Pair<HttpStatusCode, String>>()

    /** The web paths the writes were run with. */
    private val webPaths = mutableListOf<String>()

    private val origin get() = fixture.server.origin

    private suspend fun TestScope.repository(): ApiAdminRepository {
        fixture = SignedInFixture(backgroundScope, directory)
        fixture.handler = { request ->
            val key = "${request.method.value} ${request.url.encodedPath}"
            val answer = answers[key]
            when {
                key == "GET /api/v1/account/sign-in-methods" -> {
                    respond(PASSWORD_ONLY, headers = fixture.jsonHeaders)
                }

                key == "POST /api/v1/session/confirm" -> {
                    confirmed = true
                    respond(signedInSessionJson(), headers = fixture.jsonHeaders)
                }

                confirmNeeded && !confirmed && request.method.value != "GET" && key !in UNGUARDED -> {
                    respond(problem("/problems/recent-sign-in-required", 403), HttpStatusCode.Forbidden, problemJsonHeaders)
                }

                key == "PATCH /api/v1/uploads/up-1" -> {
                    val size = request.body.toByteArray().size
                    val headers = headersOf("Upload-Offset" to listOf("$size"), "Upload-File-Id" to listOf("file-9"))
                    respond("", HttpStatusCode.NoContent, headers)
                }

                answer == null -> {
                    respond(problem("/problems/not-found", 404), HttpStatusCode.NotFound, problemJsonHeaders)
                }

                answer.second.isEmpty() -> {
                    val headers =
                        if (key == "POST /api/v1/uploads") headersOf(HttpHeaders.Location, "/api/v1/uploads/up-1") else headersOf()
                    respond("", answer.first, headers)
                }

                else -> {
                    respond(answer.second, answer.first, fixture.jsonHeaders)
                }
            }
        }
        fixture.signIn()
        queryCache = QueryCache()
        val signedInApi = SignedInApi(fixture.client, fixture.auth.session)
        recentSignIn =
            RecentSignIn(signedInApi, fixture.auth.session, browser, NativePasskeys(PasskeyPrompt.Unavailable, MutableStateFlow(null)))
        val recording =
            object : RecentSignInRunner {
                override suspend fun <T> run(
                    webPath: String,
                    act: ConfirmedAct?,
                    write: suspend () -> T,
                ): RecentSignInResult<T> {
                    webPaths += webPath
                    return recentSignIn.run(webPath, act, write)
                }
            }
        return ApiAdminRepository(
            queryCache = queryCache,
            signedInApi = signedInApi,
            authRepository = fixture.auth,
            tusClient = TusClient(fixture.client, serverOrigin = { fixture.server.origin }),
            recentSignIn = recording,
        )
    }

    private fun answer(
        key: String,
        body: String = "",
        status: HttpStatusCode = if (body.isEmpty()) HttpStatusCode.NoContent else HttpStatusCode.OK,
    ) {
        answers[key] = status to body
    }

    private fun problem(
        type: String,
        status: Int,
    ) = """{"type":"$type","title":"Refused","status":$status}"""

    /** How many times [key] loaded while watched: its first load, unless it was loaded already, then each reload. */
    private fun TestScope.loadsOf(key: String): StateFlow<Int> {
        val loads = MutableStateFlow(0)
        backgroundScope.launch { queryCache.observe(key) { loads.update { it + 1 } }.collect {} }
        runCurrent()
        return loads
    }

    private fun seen() = fixture.requests.map { "${it.method} ${it.path}" }

    private fun bodyOf(key: String) = Json.parseToJsonElement(fixture.requests.last { "${it.method} ${it.path}" == key }.body)

    /** The client pretty-prints its bodies, so the JSON is compared by value. */
    private fun assertBody(
        expected: String,
        key: String,
    ) = assertEquals(Json.parseToJsonElement(expected), bodyOf(key))

    private suspend fun <T> Flow<LoadState<T>>.loaded(): T = assertIs<LoadState.Content<T>>(first { it !is LoadState.Loading }).data

    private fun tomek(
        state: MemberState = MemberState.Active,
        isAdmin: Boolean = false,
    ) = AdminMember(
        id = "m2",
        username = "tomek",
        displayName = "Tomek",
        role = MemberRole.Child,
        isAdmin = isAdmin,
        state = state,
        colour = "teal",
        avatarUrl = "$origin/api/v1/files/f1",
        birthday = Birthday(day = 3, month = 5, year = 2015),
    )

    @Test
    fun loadsTheMembers() =
        runTest {
            val repository = repository()
            answer(
                "GET /api/v1/members",
                """{"members":[${memberJson()},
                   {"id":"m3","username":"ola","displayName":"Ola","role":"parent","isAdmin":true,"state":"removed",
                    "colour":"pink","customColour":"#e0457b","avatarUrl":null,"birthday":{"day":1,"month":2}}]}""",
            )

            assertEquals(
                listOf(
                    tomek(),
                    AdminMember(
                        id = "m3",
                        username = "ola",
                        displayName = "Ola",
                        role = MemberRole.Parent,
                        isAdmin = true,
                        state = MemberState.Removed,
                        // The colour they picked shows instead of the named one.
                        colour = "#e0457b",
                        avatarUrl = null,
                        birthday = Birthday(day = 1, month = 2),
                    ),
                ),
                repository.members.loaded(),
            )
        }

    @Test
    fun loadsTheInvitations() =
        runTest {
            val repository = repository()
            answer("GET /api/v1/invitations", """{"invitations":[$INVITATION]}""")

            assertEquals(listOf(invitation), repository.invitations.loaded())
        }

    @Test
    fun creatingAnInvitationSendsItsChoicesAndLoadsTheListAgain() =
        runTest {
            val repository = repository()
            answer("POST /api/v1/invitations", issuedJson("""{"status":"failed","reason":"rejected"}"""), HttpStatusCode.Created)
            val invitations = loadsOf(AdminQueries.INVITATIONS)

            val result = repository.createInvitation(NewInvitation(MemberRole.Parent, 30, "ewa@example.com", "pl"))

            assertEquals(
                RecentSignInResult.Done(
                    IssuedInvitation(invitation, IssuedLink(JOIN_URL, invitation.expiresAt), InvitationEmail.Failed(EmailFailure.Rejected)),
                ),
                result,
            )
            assertBody(
                """{"role":"parent","lifetimeInDays":30,"email":"ewa@example.com","language":"pl"}""",
                "POST /api/v1/invitations",
            )
            runCurrent()
            assertEquals(2, invitations.value)
            assertEquals(listOf(AdminWebPaths.MEMBERS), webPaths)
        }

    @Test
    fun sendingAnInvitationAgainSaysWhatBecameOfTheEmail() =
        runTest {
            val repository = repository()
            val invitations = loadsOf(AdminQueries.INVITATIONS)

            for ((status, expected) in listOf(
                """{"status":"none"}""" to InvitationEmail.None,
                """{"status":"sent"}""" to InvitationEmail.Sent,
                """{"status":"not-set"}""" to InvitationEmail.NotSet,
                """{"status":"failed","reason":"connection-failed"}""" to InvitationEmail.Failed(EmailFailure.ConnectionFailed),
                """{"status":"failed","reason":"authentication-failed"}""" to InvitationEmail.Failed(EmailFailure.AuthenticationFailed),
            )) {
                answer("POST /api/v1/invitations/i1/send-email", issuedJson(status))
                val issued = assertIs<RecentSignInResult.Done<IssuedInvitation>>(repository.sendInvitationEmail("i1")).value
                assertEquals(expected, issued.email)
                // Each resend's reload gets its turn before the next: reloads queued together load once.
                runCurrent()
            }
            assertEquals(6, invitations.value)
        }

    @Test
    fun revokingAnInvitationLoadsTheListAgain() =
        runTest {
            val repository = repository()
            answer("DELETE /api/v1/invitations/i1")
            val invitations = loadsOf(AdminQueries.INVITATIONS)

            assertEquals(RecentSignInResult.Done(Unit), repository.revokeInvitation("i1"))
            runCurrent()
            assertEquals(2, invitations.value)
            assertEquals(listOf("DELETE /api/v1/invitations/i1"), seen())
        }

    @Test
    fun addingAMemberGivesTheirSetUpLinkAndLoadsTheMembersAgain() =
        runTest {
            val repository = repository()
            answer(
                "POST /api/v1/members",
                """{"member":${memberJson(state = "setup-pending")},
                   "setupLink":{"url":"$SETUP_URL","expiresAt":"2026-12-17T10:00:00.000Z"}}""",
                HttpStatusCode.Created,
            )
            val adminMembers = loadsOf(AdminQueries.MEMBERS)
            val members = loadsOf(MembersQueries.MEMBERS)

            val result = repository.addMember(NewMember(displayName = "Tomek", username = "tomek", role = MemberRole.Child))

            assertEquals(
                RecentSignInResult.Done(
                    AddedMember(tomek(state = MemberState.SetupPending), IssuedLink(SETUP_URL, Instant.parse("2026-12-17T10:00:00Z"))),
                ),
                result,
            )
            assertBody("""{"username":"tomek","displayName":"Tomek","role":"child"}""", "POST /api/v1/members")
            runCurrent()
            assertEquals(2, adminMembers.value)
            assertEquals(2, members.value)
            assertEquals(listOf(AdminWebPaths.MEMBERS), webPaths)
        }

    @Test
    fun loadsAMembersProfile() =
        runTest {
            val repository = repository()
            answer("GET /api/v1/members/m2/profile", profileJson())

            assertEquals(MemberProfile(tomek(), "tomek@example.com"), repository.memberProfile("m2").loaded())
        }

    @Test
    fun aClearedBirthdayIsSentAsAnExplicitNull() =
        runTest {
            val repository = repository()
            answer("PATCH /api/v1/members/m2/profile", profileJson(birthday = "null", displayName = "Tomasz"))
            val members = loadsOf(MembersQueries.MEMBERS)
            val adminMembers = loadsOf(AdminQueries.MEMBERS)

            val profile = repository.changeMemberProfile("m2", MemberProfileChange(displayName = "Tomasz", birthday = FieldChange(null)))

            assertBody("""{"displayName":"Tomasz","birthday":null}""", "PATCH /api/v1/members/m2/profile")
            assertEquals(MemberProfile(tomek().copy(displayName = "Tomasz", birthday = null), "tomek@example.com"), profile)
            // The answer is the whole profile: it is shown as it is, without loading it again.
            assertEquals(profile, repository.memberProfile("m2").loaded())
            runCurrent()
            assertEquals(2, members.value)
            assertEquals(2, adminMembers.value)
            assertEquals(listOf("PATCH /api/v1/members/m2/profile"), seen())
            // Not guarded.
            assertEquals(emptyList(), webPaths)
        }

    @Test
    fun aChangedBirthdayAndTheOtherFieldsAreSentAsSet() =
        runTest {
            val repository = repository()
            answer("PATCH /api/v1/members/m2/profile", profileJson())

            repository.changeMemberProfile(
                "m2",
                MemberProfileChange(username = "tom", colour = "green", birthday = FieldChange(Birthday(day = 4, month = 6))),
            )

            assertBody(
                """{"username":"tom","colour":"green","birthday":{"day":4,"month":6}}""",
                "PATCH /api/v1/members/m2/profile",
            )
        }

    @Test
    fun aPickedColourIsSentAsTheCustomColourAndShown() =
        runTest {
            val repository = repository()
            answer("PATCH /api/v1/members/m2/profile", profileJson(customColour = "\"#3a7bd5\""))

            val profile = repository.changeMemberProfile("m2", MemberProfileChange(colour = "#3a7bd5"))

            assertBody("""{"customColour":"#3a7bd5"}""", "PATCH /api/v1/members/m2/profile")
            assertEquals("#3a7bd5", profile.member.colour)
        }

    @Test
    fun aPhotoIsUploadedThenMadeTheMembers() =
        runTest {
            val repository = repository()
            answer("POST /api/v1/uploads", status = HttpStatusCode.Created)
            answer("PUT /api/v1/members/m2/avatar", profileJson())
            answer("DELETE /api/v1/members/m2/avatar", profileJson(avatarUrl = "null"))
            val members = loadsOf(MembersQueries.MEMBERS)

            assertEquals(MemberProfile(tomek(), "tomek@example.com"), repository.setMemberPhoto("m2", byteArrayOf(1, 2, 3)))
            assertBody("""{"fileId":"file-9"}""", "PUT /api/v1/members/m2/avatar")
            // Each write's reload gets its turn before the next write: reloads queued together load once.
            runCurrent()
            members.first { it == 2 }
            assertEquals(
                MemberProfile(tomek().copy(avatarUrl = null), "tomek@example.com"),
                repository.removeMemberPhoto("m2"),
            )
            assertEquals(
                listOf(
                    "POST /api/v1/uploads",
                    "PATCH /api/v1/uploads/up-1",
                    "PUT /api/v1/members/m2/avatar",
                    "DELETE /api/v1/members/m2/avatar",
                ),
                seen(),
            )
            runCurrent()
            members.first { it == 3 }
        }

    @Test
    fun permissionsAreSentAsAMapAndTheAnswerShown() =
        runTest {
            val repository = repository()
            answer(
                "GET /api/v1/members/m2/permissions",
                """{"permissions":[{"key":"tasks","permission":"edit","roleDefault":"edit","overridden":false},
                   {"key":"notes","permission":"none","roleDefault":"view","overridden":true}]}""",
            )
            answer(
                "PUT /api/v1/members/m2/permissions",
                """{"permissions":[{"key":"tasks","permission":"view","roleDefault":"edit","overridden":true},
                   {"key":"notes","permission":"view","roleDefault":"view","overridden":false}]}""",
            )
            assertEquals(
                listOf(
                    MemberPermission("tasks", ModulePermission.Edit, ModulePermission.Edit, overridden = false),
                    MemberPermission("notes", ModulePermission.None, ModulePermission.View, overridden = true),
                ),
                repository.memberPermissions("m2").loaded(),
            )

            val result = repository.setMemberPermissions("m2", mapOf("tasks" to ModulePermission.View, "notes" to ModulePermission.View))

            val saved =
                listOf(
                    MemberPermission("tasks", ModulePermission.View, ModulePermission.Edit, overridden = true),
                    MemberPermission("notes", ModulePermission.View, ModulePermission.View, overridden = false),
                )
            assertEquals(RecentSignInResult.Done(saved), result)
            assertBody("""{"permissions":{"tasks":"view","notes":"view"}}""", "PUT /api/v1/members/m2/permissions")
            assertEquals(saved, repository.memberPermissions("m2").loaded())
            assertEquals(listOf(AdminWebPaths.member("m2")), webPaths)
        }

    @Test
    fun loadsAMembersLinkedSignIns() =
        runTest {
            val repository = repository()
            answer(
                "GET /api/v1/members/m2/sso-links",
                """{"links":[{"id":"l-1","providerId":"p-google","providerKind":"google","providerName":"Google",
                   "providerEnabled":true,"email":"tomek@example.com","emailVerified":true,
                   "createdAt":"2026-10-01T10:00:00.000Z","lastUsedAt":null}]}""",
            )

            assertEquals(
                listOf(
                    SsoLinkItem(
                        id = "l-1",
                        providerId = "p-google",
                        providerKind = SsoProviderKind.Google,
                        providerName = "Google",
                        providerEnabled = true,
                        email = "tomek@example.com",
                        createdAt = Instant.parse("2026-10-01T10:00:00Z"),
                        lastUsedAt = null,
                    ),
                ),
                repository.memberSsoLinks("m2").loaded(),
            )
        }

    @Test
    fun readsFacebookMicrosoftAndAKindItDoesNotKnowAsAGenericProvider() =
        runTest {
            val repository = repository()

            fun link(
                kind: String,
                name: String,
            ) = """{"id":"l-$kind","providerId":"p-$kind","providerKind":"$kind","providerName":"$name",
                   "providerEnabled":true,"email":null,"emailVerified":false,
                   "createdAt":"2026-10-01T10:00:00.000Z","lastUsedAt":null}"""
            val links =
                listOf(
                    link("facebook", "Facebook"),
                    link("microsoft", "Microsoft"),
                    link("apple", "Apple"),
                    link("some-future-kind", "Later"),
                )
            answer("GET /api/v1/members/m2/sso-links", """{"links":[${links.joinToString(",")}]}""")

            assertEquals(
                listOf(SsoProviderKind.Facebook, SsoProviderKind.Microsoft, SsoProviderKind.Apple, SsoProviderKind.Oidc),
                repository.memberSsoLinks("m2").loaded().map { it.providerKind },
            )
        }

    @Test
    fun pullToRefreshLoadsAMembersPermissionsAndLinkedSignInsAgain() =
        runTest {
            val repository = repository()
            val permissions = loadsOf(AdminQueries.memberPermissions("m2"))
            val links = loadsOf(AdminQueries.memberSsoLinks("m2"))

            repository.refreshMemberPermissions("m2")
            runCurrent()
            assertEquals(2, permissions.value)
            assertEquals(1, links.value)

            repository.refreshMemberSsoLinks("m2")
            runCurrent()
            assertEquals(2, links.value)
        }

    @Test
    fun eachWriteOnAMemberLoadsTheMembersAgain() =
        runTest {
            val repository = repository()
            answer("POST /api/v1/members/m2/setup-link", """{"url":"$SETUP_URL","expiresAt":"2026-12-17T10:00:00.000Z"}""")
            answer("POST /api/v1/members/m2/one-time-password")
            answer("DELETE /api/v1/members/m2/sso-links/l-1")
            answer("PUT /api/v1/members/m2/admin", memberJson(isAdmin = true))
            answer("PUT /api/v1/members/m2/disabled", memberJson(state = "disabled"))
            answer("DELETE /api/v1/members/m2/sessions", """{"count":3}""")
            answer("DELETE /api/v1/members/m2")
            val adminMembers = loadsOf(AdminQueries.MEMBERS)
            val members = loadsOf(MembersQueries.MEMBERS)
            val links = loadsOf(AdminQueries.memberSsoLinks("m2"))

            assertEquals(
                RecentSignInResult.Done(IssuedLink(SETUP_URL, Instant.parse("2026-12-17T10:00:00Z"))),
                repository.issueSetupLink("m2"),
            )
            assertEquals(RecentSignInResult.Done(Unit), repository.setOneTimePassword("m2", "temporary-1"))
            assertBody("""{"password":"temporary-1"}""", "POST /api/v1/members/m2/one-time-password")
            assertEquals(RecentSignInResult.Done(Unit), repository.unlinkMemberSso("m2", "l-1"))
            assertEquals(RecentSignInResult.Done(tomek(isAdmin = true)), repository.setMemberAdmin("m2", isAdmin = true))
            assertBody("""{"isAdmin":true}""", "PUT /api/v1/members/m2/admin")
            assertEquals(RecentSignInResult.Done(tomek(state = MemberState.Disabled)), repository.setMemberDisabled("m2", disabled = true))
            assertBody("""{"disabled":true}""", "PUT /api/v1/members/m2/disabled")
            assertEquals(RecentSignInResult.Done(3), repository.endMemberSessions("m2"))
            assertEquals(RecentSignInResult.Done(Unit), repository.removeMember("m2"))

            assertEquals(
                listOf(
                    "POST /api/v1/members/m2/setup-link",
                    "POST /api/v1/members/m2/one-time-password",
                    "DELETE /api/v1/members/m2/sso-links/l-1",
                    "PUT /api/v1/members/m2/admin",
                    "PUT /api/v1/members/m2/disabled",
                    "DELETE /api/v1/members/m2/sessions",
                    "DELETE /api/v1/members/m2",
                ),
                seen(),
            )
            assertEquals(List(7) { AdminWebPaths.member("m2") }, webPaths)
            runCurrent()
            // Each write invalidates both lists; a watched key loads once per run of the dispatcher at most.
            assertTrue(adminMembers.value >= 2)
            assertTrue(members.value >= 2)
            assertEquals(2, links.value)
        }

    @Test
    fun makingAnAdminOrDisablingAnswersOnceTheMembersShowIt() =
        runTest {
            val repository = repository()
            answer("GET /api/v1/members", """{"members":[${memberJson()}]}""")
            answer("PUT /api/v1/members/m2/admin", memberJson(isAdmin = true))
            answer("PUT /api/v1/members/m2/disabled", memberJson(isAdmin = true, state = "disabled"))
            // The member's page shows the family's list meanwhile.
            backgroundScope.launch { repository.members.collect {} }
            assertEquals(listOf(tomek()), repository.members.loaded())

            answer("GET /api/v1/members", """{"members":[${memberJson(isAdmin = true)}]}""")
            repository.setMemberAdmin("m2", isAdmin = true)

            // Loaded again before the write answered, so a second tap meanwhile makes the opposite change.
            assertEquals(listOf("PUT /api/v1/members/m2/admin", "GET /api/v1/members"), seen().takeLast(2))
            assertEquals(listOf(tomek(isAdmin = true)), repository.members.loaded())

            answer("GET /api/v1/members", """{"members":[${memberJson(isAdmin = true, state = "disabled")}]}""")
            repository.setMemberDisabled("m2", disabled = true)

            assertEquals(listOf("PUT /api/v1/members/m2/disabled", "GET /api/v1/members"), seen().takeLast(2))
            assertEquals(listOf(tomek(isAdmin = true, state = MemberState.Disabled)), repository.members.loaded())
        }

    @Test
    fun aChangedProfileLoadsTheCalendarsBirthdaysAgain() =
        runTest {
            val repository = repository()
            answer("PATCH /api/v1/members/m2/profile", profileJson(birthday = """{"day":4,"month":6}"""))
            val birthdays = loadsOf("${CalendarQueries.BIRTHDAYS}/2026-12-01/2027-12-01")
            val occurrences = loadsOf("${CalendarQueries.OCCURRENCES}/2026-12-01/2027-01-01/Europe/Warsaw/all")

            repository.changeMemberProfile("m2", MemberProfileChange(birthday = FieldChange(Birthday(day = 4, month = 6))))

            runCurrent()
            assertEquals(2, birthdays.value)
            assertEquals(2, occurrences.value)
        }

    @Test
    fun loadsAndChangesTheFamilysSettings() =
        runTest {
            val repository = repository()
            answer("GET /api/v1/settings/family", """{"name":"Nowak","timeZone":"Europe/Warsaw"}""")
            answer("PUT /api/v1/settings/family", """{"name":null,"timeZone":"Europe/London"}""")
            assertEquals(FamilySettings("Nowak", "Europe/Warsaw"), repository.familySettings.loaded())

            val result = repository.changeFamilySettings(FamilySettings(name = null, timeZone = "Europe/London"))

            assertEquals(RecentSignInResult.Done(FamilySettings(null, "Europe/London")), result)
            assertBody("""{"name":"","timeZone":"Europe/London"}""", "PUT /api/v1/settings/family")
            assertEquals(FamilySettings(null, "Europe/London"), repository.familySettings.loaded())
            // The answer is the signed-in family from now on, so Today's top bar follows without reading the session.
            assertEquals(Family(name = null, timeZone = "Europe/London"), signedInFamily())
            assertEquals(listOf("GET /api/v1/settings/family", "PUT /api/v1/settings/family"), seen())
            assertEquals(listOf(AdminWebPaths.FAMILY), webPaths)
        }

    @Test
    fun theSavedFamilyNameIsKeptAcrossARestart() =
        runTest {
            val repository = repository()
            answer("PUT /api/v1/settings/family", """{"name":"Kowalscy","timeZone":"Europe/Warsaw"}""")

            repository.changeFamilySettings(FamilySettings(name = "Kowalscy", timeZone = "Europe/Warsaw"))
            fixture.auth.restore()

            assertEquals(Family(name = "Kowalscy", timeZone = "Europe/Warsaw"), signedInFamily())
        }

    private fun signedInFamily(): Family = assertIs<SessionState.SignedIn>(fixture.auth.session.value).family

    @Test
    fun switchingAModuleLoadsTheEnabledModulesAtOnce() =
        runTest {
            val repository = repository()
            answer(
                "GET /api/v1/modules",
                """{"modules":[{"key":"tasks","on":true,"requires":[],"permission":"edit"},
                   {"key":"rewards","on":false,"requires":["tasks"],"permission":"none"}]}""",
            )
            answer("PUT /api/v1/modules/rewards/switch", """{"key":"rewards","on":true,"requires":["tasks"],"permission":"edit"}""")
            assertEquals(
                listOf(
                    ModuleSwitch("tasks", on = true, requires = emptyList(), permission = ModulePermission.Edit),
                    ModuleSwitch("rewards", on = false, requires = listOf("tasks"), permission = ModulePermission.None),
                ),
                repository.modules.loaded(),
            )
            val enabled = loadsOf(ModuleQueries.ENABLED)
            val modules = loadsOf(AdminQueries.MODULES)

            val result = repository.switchModule("rewards", on = true)

            assertEquals(
                RecentSignInResult.Done(ModuleSwitch("rewards", on = true, requires = listOf("tasks"), permission = ModulePermission.Edit)),
                result,
            )
            assertBody("""{"on":true}""", "PUT /api/v1/modules/rewards/switch")
            // Loaded again before the switch answers, so the bar follows without waiting for the live event.
            assertEquals(2, enabled.value)
            // Loaded already above, so watching it loaded nothing until the switch loaded it again, before answering.
            assertEquals(1, modules.value)
            assertEquals(listOf(AdminWebPaths.MODULES), webPaths)
        }

    @Test
    fun aWriteNeedingARecentSignInIsMadeAgainOnceConfirmed() =
        runTest {
            val repository = repository()
            confirmNeeded = true
            answer("PUT /api/v1/members/m2/admin", memberJson(isAdmin = true))
            val members = loadsOf(MembersQueries.MEMBERS)

            val result = async { repository.setMemberAdmin("m2", isAdmin = true) }
            recentSignIn.prompt.first { it != null }
            recentSignIn.confirm(PASSWORD)

            assertEquals(RecentSignInResult.Done(tomek(isAdmin = true)), result.await())
            assertEquals(
                listOf(
                    "PUT /api/v1/members/m2/admin",
                    "GET /api/v1/account/sign-in-methods",
                    "POST /api/v1/session/confirm",
                    "PUT /api/v1/members/m2/admin",
                ),
                seen(),
            )
            runCurrent()
            assertEquals(2, members.value)
        }

    @Test
    fun aCancelledWriteChangesNothing() =
        runTest {
            val repository = repository()
            confirmNeeded = true
            answer("DELETE /api/v1/invitations/i1")
            answer("DELETE /api/v1/members/m2")
            val invitations = loadsOf(AdminQueries.INVITATIONS)
            val adminMembers = loadsOf(AdminQueries.MEMBERS)
            val members = loadsOf(MembersQueries.MEMBERS)

            val revoked = async { repository.revokeInvitation("i1") }
            recentSignIn.prompt.first { it != null }
            recentSignIn.cancel()
            assertEquals(RecentSignInResult.Cancelled, revoked.await())

            val removed = async { repository.removeMember("m2") }
            recentSignIn.prompt.first { it != null }
            recentSignIn.cancel()
            assertEquals(RecentSignInResult.Cancelled, removed.await())

            assertEquals(
                listOf(
                    "DELETE /api/v1/invitations/i1",
                    "GET /api/v1/account/sign-in-methods",
                    "DELETE /api/v1/members/m2",
                    "GET /api/v1/account/sign-in-methods",
                ),
                seen(),
            )
            runCurrent()
            assertEquals(1, invitations.value)
            assertEquals(1, adminMembers.value)
            assertEquals(1, members.value)
        }

    private fun refusal(
        type: String,
        vararg reasons: String,
    ) = ApiProblemException(ApiProblem(type = type, title = "Refused", status = 409, reasons = reasons.toList()), headersOf())

    @Test
    fun namesTheRefusalsTheScreensExplain() {
        assertEquals(AdminRefusal.UsernameTaken, refusal("/problems/username-taken").toAdminRefusal())
        assertEquals(AdminRefusal.LastAdmin, refusal("/problems/last-admin").toAdminRefusal())
        assertEquals(AdminRefusal.NotFound, refusal("/problems/not-found").toAdminRefusal())
        assertEquals(
            AdminRefusal.ModuleRequiresModule(listOf("tasks")),
            refusal("/problems/module-requires-module", "tasks").toAdminRefusal(),
        )
        assertEquals(AdminRefusal.InvitationHasNoEmail, refusal("/problems/invitation-has-no-email").toAdminRefusal())
        assertNull(refusal("/problems/rate-limited").toAdminRefusal())
    }

    private fun memberJson(
        state: String = "active",
        isAdmin: Boolean = false,
    ) = """{"id":"m2","username":"tomek","displayName":"Tomek","role":"child","isAdmin":$isAdmin,"state":"$state",
           "colour":"teal","customColour":null,"avatarUrl":"/api/v1/files/f1",
           "birthday":{"day":3,"month":5,"year":2015}}"""

    private fun profileJson(
        birthday: String = """{"day":3,"month":5,"year":2015}""",
        displayName: String = "Tomek",
        avatarUrl: String = "\"/api/v1/files/f1\"",
        customColour: String = "null",
    ) = """{"id":"m2","username":"tomek","displayName":"$displayName","role":"child","isAdmin":false,"state":"active",
           "colour":"teal","customColour":$customColour,"avatarUrl":$avatarUrl,"birthday":$birthday,
           "email":"tomek@example.com","pendingEmail":null,"emailConfirmationAvailable":true,"language":null,"timeZone":null}"""

    private fun issuedJson(email: String) = """{"invitation":$INVITATION,"url":"$JOIN_URL","email":$email}"""

    private val invitation =
        Invitation(
            id = "i1",
            role = MemberRole.Parent,
            createdBy = "m1",
            createdAt = Instant.parse("2026-12-01T10:00:00Z"),
            expiresAt = Instant.parse("2026-12-31T10:00:00Z"),
            email = "ewa@example.com",
            language = "pl",
            emailedAt = Instant.parse("2026-12-01T10:00:01Z"),
        )

    private companion object {
        const val PASSWORD = "correct horse battery staple"
        const val JOIN_URL = "https://home.example/join#token-1"
        const val SETUP_URL = "https://home.example/setup#token-2"

        const val INVITATION =
            """{"id":"i1","role":"parent","createdBy":"m1","createdAt":"2026-12-01T10:00:00.000Z",
               "expiresAt":"2026-12-31T10:00:00.000Z","email":"ewa@example.com","language":"pl",
               "emailedAt":"2026-12-01T10:00:01.000Z"}"""

        const val PASSWORD_ONLY =
            """{"methods":[{"kind":"password"}],"secondFactors":[],"recoveryCodesLeft":0,
               "secondFactorRequired":false,"secondStepRequired":false}"""

        /** The writes Confirm it's you doesn't guard. */
        val UNGUARDED =
            setOf(
                "POST /api/v1/uploads",
                "PATCH /api/v1/uploads/up-1",
                "PATCH /api/v1/members/m2/profile",
                "PUT /api/v1/members/m2/avatar",
                "DELETE /api/v1/members/m2/avatar",
            )
    }
}
