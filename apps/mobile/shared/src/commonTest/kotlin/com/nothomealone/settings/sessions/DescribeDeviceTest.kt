package com.nothomealone.settings.sessions

import kotlin.test.Test
import kotlin.test.assertEquals

/** The web's describeDevice cases (apps/web/src/sessions.test.tsx), and the app's own user agents. */
class DescribeDeviceTest {
    @Test
    fun readsTheBrowserAndSystemOfCommonUserAgents() {
        listOf(
            Triple(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
                "Edge",
                "Windows",
            ),
            Triple(
                "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
                "Chrome",
                "Android",
            ),
            Triple(
                "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
                "Safari",
                "iOS",
            ),
            Triple("Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", "Firefox", "Linux"),
            Triple("curl/8.5.0", null, null),
        ).forEach { (userAgent, browser, system) ->
            assertEquals(DeviceDescription(browser, system), describeDevice(userAgent), userAgent)
        }
    }

    @Test
    fun readsTheDevicesOfTheWebsSessionsPage() {
        assertEquals(
            DeviceDescription("Firefox", "Windows"),
            describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0"),
        )
        assertEquals(
            DeviceDescription("Safari", "macOS"),
            describeDevice(
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
            ),
        )
        assertEquals(DeviceDescription(null, "Android"), describeDevice("NotHomeAlone/1.0 (Android 15)"))
    }

    @Test
    fun readsNothingFromNoUserAgent() {
        assertEquals(DeviceDescription(browser = null, system = null), describeDevice(null))
    }

    @Test
    fun readsTheSystemAndPhoneOfTheAppsUserAgent() {
        assertEquals(
            AppDeviceDescription(system = "Android 16", device = "Google Pixel 9"),
            describeAppDevice("NotHomeAlone/0.1.0 (Android 16; Google Pixel 9)"),
        )
        assertEquals(
            AppDeviceDescription(system = "Android 15", device = "samsung SM-X710"),
            describeAppDevice("NotHomeAlone/1.2.0-beta.1 (Android 15; samsung SM-X710)"),
        )
    }

    @Test
    fun readsTheSystemAloneFromAnEarlyAppsUserAgent() {
        assertEquals(AppDeviceDescription(system = "Android 15", device = null), describeAppDevice("NotHomeAlone/1.0 (Android 15)"))
    }

    @Test
    fun readsNothingFromAUserAgentThatIsntTheApps() {
        listOf(
            null,
            "",
            "curl/8.5.0",
            "NotHomeAlone/0.1.0",
            "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
        ).forEach { userAgent ->
            assertEquals(AppDeviceDescription(system = null, device = null), describeAppDevice(userAgent), "$userAgent")
        }
    }
}
