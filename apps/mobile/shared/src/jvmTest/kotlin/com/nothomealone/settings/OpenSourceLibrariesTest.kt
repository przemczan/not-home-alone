package com.nothomealone.settings

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class OpenSourceLibrariesTest {
    @Test
    fun eachLibraryHasItsLicencesAndItsPages() {
        val libraries = openSourceLibrariesOf(JSON)

        assertEquals(
            listOf(
                OpenSourceLibrary(
                    name = "Activity Compose",
                    licences = listOf("Apache License 2.0"),
                    licenceUrl = "https://spdx.org/licenses/Apache-2.0.html",
                    website = "https://developer.android.com/jetpack/androidx/releases/activity#1.13.0",
                    licenceText = "Licensed under the Apache License, Version 2.0.",
                ),
                OpenSourceLibrary("Tink", emptyList(), website = "https://github.com/tink-crypto/tink-java"),
            ),
            libraries,
        )
    }

    @Test
    fun artifactsUnderOneNameListOnceWithEveryLicence() {
        val libraries = openSourceLibrariesOf(SAME_NAME_JSON)

        assertEquals(
            listOf(OpenSourceLibrary("Koin", listOf("Apache License 2.0", "MIT License"), "https://spdx.org/licenses/Apache-2.0.html")),
            libraries,
        )
    }

    @Test
    fun aMissingEmptyOrUnreadableListIsAnErrorNotAnEmptyList() {
        assertFailsWith<OpenSourceLibrariesMissing> { openSourceLibrariesFrom(null) }
        assertFailsWith<OpenSourceLibrariesMissing> { openSourceLibrariesFrom("""{"libraries":[]}""") }
        assertFailsWith<OpenSourceLibrariesMissing> { openSourceLibrariesFrom("not json") }
        assertEquals(2, openSourceLibrariesFrom(JSON).size)
    }

    private companion object {
        /** Two libraries as the AboutLibraries plugin writes them, the second without a licence or a website. */
        const val JSON =
            """
            {"libraries":[
              {"uniqueId":"com.google.crypto.tink:tink-android","artifactVersion":"1.24.0","name":"Tink","description":"",
               "developers":[],"scm":{"url":"https://github.com/tink-crypto/tink-java"},"licenses":[],"funding":[]},
              {"uniqueId":"androidx.activity:activity-compose","artifactVersion":"1.13.0","name":"Activity Compose",
               "description":"Compose integration with Activity",
               "website":"https://developer.android.com/jetpack/androidx/releases/activity#1.13.0",
               "developers":[{"name":"The Android Open Source Project"}],"licenses":["Apache-2.0"],"funding":[]}
            ],
            "licenses":{"Apache-2.0":{"name":"Apache License 2.0","url":"https://spdx.org/licenses/Apache-2.0.html",
              "content":"Licensed under the Apache License, Version 2.0.","spdxId":"Apache-2.0","hash":"Apache-2.0"}}}
            """

        /** One library in three artifacts under one name, one of them with a second licence. */
        const val SAME_NAME_JSON =
            """
            {"libraries":[
              {"uniqueId":"io.insert-koin:koin-core","artifactVersion":"4.1.0","name":"Koin","licenses":["Apache-2.0"]},
              {"uniqueId":"io.insert-koin:koin-android","artifactVersion":"4.1.0","name":"Koin","licenses":["Apache-2.0"]},
              {"uniqueId":"io.insert-koin:koin-compose","artifactVersion":"4.1.0","name":"Koin","licenses":["Apache-2.0","MIT"]}
            ],
            "licenses":{"Apache-2.0":{"name":"Apache License 2.0","url":"https://spdx.org/licenses/Apache-2.0.html",
              "spdxId":"Apache-2.0","hash":"Apache-2.0"},
              "MIT":{"name":"MIT License","url":"https://spdx.org/licenses/MIT.html","spdxId":"MIT","hash":"MIT"}}}
            """
    }
}
