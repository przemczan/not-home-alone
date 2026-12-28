package com.nothomealone.shell

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.emptyPreferences
import app.cash.turbine.test
import com.nothomealone.api.models.ListModules200ResponseModulesInner
import com.nothomealone.api.models.ListModules200ResponseModulesInner.Permission
import com.nothomealone.auth.Family
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.auth.testServer
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.ProblemTypes
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModuleQueries
import com.nothomealone.platform.DeviceSettings
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

class MemberBarTest {
    private val phone = DeviceSettings(InMemoryPreferences())
    private val session = MutableStateFlow(signedIn("m1"))

    private var fetchOpen: suspend () -> Set<String> = { OPEN }
    private var fetchPicked: suspend () -> List<String>? = { PICKED }
    private var savePicked: suspend (List<String>?) -> List<String>? = { it }

    /** The app as it starts: the phone's settings are kept, the QueryCache is empty. */
    private fun startApp(queryCache: QueryCache = QueryCache()): MemberBar {
        val enabledModules =
            EnabledModules(queryCache, { emptyList() }) {
                fetchOpen().map {
                    ListModules200ResponseModulesInner(
                        key = it,
                        on = true,
                        requires = emptyList(),
                        permission = Permission.edit,
                    )
                }
            }
        return MemberBar(queryCache, enabledModules, phone, session, { fetchPicked() }, { savePicked(it) })
    }

    private suspend fun MemberBar.load() = modules.first { it != null }

    private fun goOffline() {
        fetchOpen = { error("offline") }
        fetchPicked = { error("offline") }
    }

    @Test
    fun aSavedBarShowsAndStaysOnThePhone() =
        runTest {
            val saved = listOf(ModuleKeys.NOTES, ModuleKeys.CHAT)
            val memberBar = startApp()
            memberBar.modules.test {
                assertNull(awaitItem())
                assertEquals(PICKED, awaitItem()?.picked)
                memberBar.save(saved)
                assertEquals(saved, awaitItem()?.picked)
                memberBar.save(null)
                assertEquals(BarModules(OPEN, picked = null), awaitItem())
            }

            goOffline()
            assertEquals(BarModules(OPEN, null), startApp().load())
        }

    @Test
    fun aBarThatCouldNotBeSavedStaysAsItWas() =
        runTest {
            savePicked = { error("offline") }
            val memberBar = startApp()
            memberBar.load()

            assertFailsWith<IllegalStateException> { memberBar.save(listOf(ModuleKeys.NOTES)) }
            assertEquals(PICKED, memberBar.load()?.picked)
        }

    @Test
    fun saysNothingUntilThePicksAreKnownSoTheDefaultNeverShowsFirst() =
        runTest {
            val answer = CompletableDeferred<List<String>?>()
            fetchPicked = { answer.await() }

            startApp().modules.test {
                assertNull(awaitItem())
                testScheduler.advanceUntilIdle()
                expectNoEvents()

                answer.complete(PICKED)
                assertEquals(BarModules(OPEN, PICKED), awaitItem())
            }
        }

    @Test
    fun theAppOpensWithTheLastBarAndKeepsItOffline() =
        runTest {
            startApp().load()
            goOffline()

            val restarted = startApp()
            restarted.modules.test {
                assertEquals(BarModules(OPEN, PICKED), awaitItem())
                testScheduler.advanceUntilIdle()
                expectNoEvents()
            }
            assertEquals(BarModules(OPEN, PICKED), restarted.current)
        }

    @Test
    fun followsPicksChangedOnAnotherDeviceAndAModuleSwitched() =
        runTest {
            val queryCache = QueryCache()
            startApp(queryCache).modules.test {
                assertNull(awaitItem())
                assertEquals(BarModules(OPEN, PICKED), awaitItem())

                fetchPicked = { null }
                queryCache.invalidate(ModuleQueries.BAR)
                assertEquals(BarModules(OPEN, picked = null), awaitItem())

                fetchOpen = { setOf(ModuleKeys.CHAT) }
                queryCache.invalidate(ModuleQueries.ENABLED)
                assertEquals(BarModules(setOf(ModuleKeys.CHAT), picked = null), awaitItem())
            }
        }

    @Test
    fun aServerTooOldToKeepBarsGivesTheDefaultAlsoOverPicksKeptBefore() =
        runTest {
            startApp().load()
            fetchPicked = { throw notFound(ProblemTypes.NOT_FOUND) }

            startApp().modules.test {
                assertEquals(BarModules(OPEN, PICKED), awaitItem())
                assertEquals(BarModules(OPEN, picked = null), awaitItem())
            }
        }

    @Test
    fun aProxysOwn404WhileTheServerIsAwayKeepsTheMembersBar() =
        runTest {
            startApp().load()
            fetchPicked = { throw notFound(type = "about:blank") }

            startApp().modules.test {
                assertEquals(BarModules(OPEN, PICKED), awaitItem())
                testScheduler.advanceUntilIdle()
                expectNoEvents()
            }
        }

    @Test
    fun picksThatFailToLoadGiveTheDefaultOnlyWhileNoneAreKnownAndAreNotKept() =
        runTest {
            fetchPicked = { error("server error") }
            assertEquals(BarModules(OPEN, picked = null), startApp().load())
            assertNull(phone.memberBar())
        }

    @Test
    fun anotherMembersBarIsNeverShown() =
        runTest {
            val memberBar = startApp()
            memberBar.load()
            goOffline()

            session.value = signedIn("m2")

            assertNull(memberBar.current)
            assertNull(memberBar.modules.first())
            assertNull(startApp().modules.first())
        }

    @Test
    fun signingOutForgetsTheBar() =
        runTest {
            val memberBar = startApp()
            memberBar.load()

            memberBar.clear()

            assertNull(memberBar.current)
            assertNull(phone.memberBar())
        }

    private fun notFound(type: String) = ApiProblemException(ApiProblem(type, "Not found", 404), Headers.Empty)

    private fun signedIn(memberId: String) =
        SessionState.SignedIn(testServer, SignedInMember(memberId, "Anna Nowak", isAdmin = false), Family("Nowakowie"))

    private class InMemoryPreferences : DataStore<Preferences> {
        override val data = MutableStateFlow(emptyPreferences())

        override suspend fun updateData(transform: suspend (Preferences) -> Preferences): Preferences =
            transform(data.value).also { data.value = it }
    }

    private companion object {
        val OPEN = setOf(ModuleKeys.SHOPPING_LIST, ModuleKeys.CHAT, ModuleKeys.NOTES)
        val PICKED = listOf(ModuleKeys.NOTES, ModuleKeys.CALENDAR, ModuleKeys.CHAT)
    }
}
