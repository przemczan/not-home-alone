package com.nothomealone.settings

import kotlin.test.Test
import kotlin.test.assertEquals

class OpenSourceLibrariesTest {
    @Test
    fun eachLibraryHasItsLicencesNamesAndPage() {
        val libraries = openSourceLibrariesOf(JSON)

        assertEquals(
            listOf(
                OpenSourceLibrary("Activity Compose", listOf("Apache License 2.0"), "https://spdx.org/licenses/Apache-2.0.html"),
                OpenSourceLibrary("Tink", emptyList(), "https://github.com/tink-crypto/tink-java"),
            ),
            libraries,
        )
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
              "spdxId":"Apache-2.0","hash":"Apache-2.0"}}}
            """
    }
}
