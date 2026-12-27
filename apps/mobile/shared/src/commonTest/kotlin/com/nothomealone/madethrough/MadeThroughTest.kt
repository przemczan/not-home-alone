package com.nothomealone.madethrough

import com.nothomealone.api.infrastructure.ApiClient
import com.nothomealone.api.models.GetShoppingList200ResponseItemsInner
import com.nothomealone.shoppinglist.data.toShoppingItem
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals

/** What an item was made through, from the server's answer. */
class MadeThroughTest {
    private val json = Json(ApiClient.JSON_DEFAULT) { ignoreUnknownKeys = true }

    /** A shopping item as the server answers it, with [fields] at its end. */
    private fun madeThroughOf(fields: String): MadeThrough =
        json
            .decodeFromString(
                GetShoppingList200ResponseItemsInner.serializer(),
                """{"id":"i1","name":"Milk","quantity":1,"unit":null,"category":"dairy","note":null,"addedBy":"m1",""" +
                    """"addedAt":"2026-12-10T10:00:00Z","boughtBy":null,"boughtAt":null$fields}""",
            ).toShoppingItem()
            .madeThrough

    @Test
    fun theConnectionsMapWithTheMemberAnAssistantActsAs() {
        val item =
            madeThroughOf(
                ""","addedThrough":{"id":"c1","name":"Claude","memberId":"m1"},""" +
                    """"changedThrough":{"id":"c2","name":"Home Assistant","memberId":null}""",
            )

        assertEquals(ThroughConnection("c1", "Claude", "m1"), item.added)
        assertEquals(ThroughConnection("c2", "Home Assistant", null), item.changed)
    }

    @Test
    fun anOlderServerThatLeavesThemOutMadeItDirectly() {
        assertEquals(MadeThrough.Directly, madeThroughOf(""))
    }
}
