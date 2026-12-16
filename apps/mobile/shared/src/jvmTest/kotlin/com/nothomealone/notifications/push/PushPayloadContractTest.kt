package com.nothomealone.notifications.push

import kotlinx.serialization.ExperimentalSerializationApi
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.fail

/**
 * The app reads every field of `pushPayloadSchema` in packages/contracts/src/notifications/push-payload.ts,
 * the payload the server's web push channel sends, so a field added there fails here until the app decides
 * whether to read it. (shared/build.gradle.kts makes the contract the tests' input, so a change there runs it.)
 */
class PushPayloadContractTest {
    private val repository: File =
        generateSequence(File("").absoluteFile) { it.parentFile }.firstOrNull { File(it, "pnpm-workspace.yaml").exists() }
            ?: fail("The repository's root, with pnpm-workspace.yaml, isn't above ${File("").absolutePath}")

    @OptIn(ExperimentalSerializationApi::class)
    @Test
    fun readsEveryFieldOfTheContract() {
        val contract = File(repository, "packages/contracts/src/notifications/push-payload.ts").readText()
        val schema = contract.substringAfter("export const pushPayloadSchema = z.object({").substringBefore("\n});")
        val contractFields = FIELD.findAll(schema).map { it.groupValues[1] }.toSet()
        val descriptor = PushPayload.serializer().descriptor
        val appFields = (0 until descriptor.elementsCount).map(descriptor::getElementName).toSet()

        assertEquals(contractFields, appFields)
    }

    private companion object {
        /** A key of the schema's object, indented two spaces, as Prettier writes it. */
        val FIELD = Regex("""^ {2}(\w+): z""", RegexOption.MULTILINE)
    }
}
