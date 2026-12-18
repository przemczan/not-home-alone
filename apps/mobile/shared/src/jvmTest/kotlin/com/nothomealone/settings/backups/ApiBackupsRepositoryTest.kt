package com.nothomealone.settings.backups

import app.cash.turbine.test
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.api.problemJsonHeaders
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.profile.SignedInFixture
import com.nothomealone.settings.InstallMethod
import io.ktor.client.engine.mock.respond
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import kotlinx.datetime.LocalDate
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertIs
import kotlin.test.assertTrue
import kotlin.time.Instant

class ApiBackupsRepositoryTest {
    private val directory = Files.createTempDirectory("api-backups-repository-test")

    @AfterTest
    fun cleanUp() {
        directory.toFile().deleteRecursively()
    }

    private lateinit var fixture: SignedInFixture

    /** What `POST /settings/backups/snapshots` answers: the new status, or a problem's type. */
    private var takeAnswer: String? = null

    private fun statusJson(snapshots: String) =
        """
        {"installMethod":"container",
         "failing":{"context":"not-mounted","day":"2026-12-17"},
         "lastSnapshot":{"at":"2026-12-18T03:00:00.000Z","kind":"daily","outcome":"ok","reason":null,"bytes":3221225472},
         "nextRunAt":"2026-12-19T03:00:00.000Z",
         "snapshots":[$snapshots],
         "target":{"folder":"/mnt/usb/backups","freeBytes":4000000000000},
         "lastArchive":{"at":"2026-12-17T03:05:00.000Z","outcome":"failed","reason":"not-mounted"},
         "dataVolume":{"freeBytes":2147483648,"reserveBytes":5368709120}}
        """.trimIndent()

    private val daily =
        """{"name":"daily-20261218T030000000Z","kind":"daily","takenAt":"2026-12-18T03:00:00.000Z",
            "path":"/var/lib/nothomealone/backups/daily-20261218T030000000Z","bytes":3221225472}"""

    private val manual =
        """{"name":"manual-20261218T120000000Z","kind":"manual","takenAt":"2026-12-18T12:00:00.000Z",
            "path":"/var/lib/nothomealone/backups/manual-20261218T120000000Z","bytes":3221225999}"""

    private suspend fun TestScope.repository(): ApiBackupsRepository {
        fixture = SignedInFixture(backgroundScope, directory)
        fixture.handler = { request ->
            when ("${request.method.value} ${request.url.encodedPath}") {
                "GET /api/v1/settings/backups" -> {
                    respond(statusJson(daily), headers = fixture.jsonHeaders)
                }

                "POST /api/v1/settings/backups/snapshots" -> {
                    val answer = checkNotNull(takeAnswer)
                    if (answer.startsWith("/problems/")) {
                        respond("""{"type":"$answer","title":"Refused","status":409}""", HttpStatusCode.Conflict, problemJsonHeaders)
                    } else {
                        respond(answer, HttpStatusCode.Created, fixture.jsonHeaders)
                    }
                }

                else -> {
                    respond(
                        """{"type":"/problems/not-found","title":"Not found","status":404}""",
                        HttpStatusCode.NotFound,
                        problemJsonHeaders,
                    )
                }
            }
        }
        fixture.signIn()
        return ApiBackupsRepository(QueryCache(), SignedInApi(fixture.client, fixture.auth.session))
    }

    private fun seen() = fixture.requests.map { "${it.method} ${it.path}" }

    @Test
    fun loadsTheStatusWithSizesBeyondTwoGigabytes() =
        runTest {
            val repository = repository()

            repository.status.test {
                assertEquals(LoadState.Loading, awaitItem())
                val status = assertIs<LoadState.Content<BackupStatus>>(awaitItem()).data
                assertEquals(
                    BackupStatus(
                        installMethod = InstallMethod.Container,
                        failing = BackupFailing(BackupFailedContext.NotMounted, LocalDate(2026, 12, 17)),
                        lastSnapshot =
                            LastSnapshot(
                                at = Instant.parse("2026-12-18T03:00:00Z"),
                                kind = SnapshotKind.Daily,
                                outcome = BackupOutcome.Ok,
                                reason = null,
                                bytes = 3_221_225_472L,
                            ),
                        nextRunAt = Instant.parse("2026-12-19T03:00:00Z"),
                        snapshots =
                            listOf(
                                Snapshot(
                                    name = "daily-20261218T030000000Z",
                                    kind = SnapshotKind.Daily,
                                    takenAt = Instant.parse("2026-12-18T03:00:00Z"),
                                    path = "/var/lib/nothomealone/backups/daily-20261218T030000000Z",
                                    bytes = 3_221_225_472L,
                                ),
                            ),
                        target = BackupTarget("/mnt/usb/backups", 4_000_000_000_000L),
                        lastArchive = LastArchive(Instant.parse("2026-12-17T03:05:00Z"), BackupOutcome.Failed, "not-mounted"),
                        dataVolume = DataVolume(freeBytes = 2_147_483_648L, reserveBytes = 5_368_709_120L),
                    ),
                    status,
                )
                assertTrue(status.dataVolume.belowReserve)
            }
        }

    @Test
    fun backingUpNowPutsTheNewStatusInPlace() =
        runTest {
            val repository = repository()
            takeAnswer = statusJson("$manual,$daily")

            repository.status.test {
                skipItems(2)
                val taken = repository.backUpNow()

                assertEquals(taken, assertIs<LoadState.Content<BackupStatus>>(awaitItem()).data)
                assertEquals(listOf("manual-20261218T120000000Z", "daily-20261218T030000000Z"), taken.snapshots.map { it.name })
                assertEquals(SnapshotKind.Manual, taken.snapshots.first().kind)
            }
            assertEquals(listOf("GET /api/v1/settings/backups", "POST /api/v1/settings/backups/snapshots"), seen())
        }

    @Test
    fun aBackupAlreadyRunningIsTheBusyProblem() =
        runTest {
            val repository = repository()
            takeAnswer = BackupProblems.BUSY

            val refused = assertFailsWith<ApiProblemException> { repository.backUpNow() }

            assertEquals(BackupProblems.BUSY, refused.problem.type)
        }
}
