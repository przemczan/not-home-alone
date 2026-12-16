package com.nothomealone.platform

// The JVM target only runs tests (docs/mobile-app/decisions/0010).
actual fun currentSystem(): SystemDescription =
    SystemDescription(
        release = "${System.getProperty("os.name")} ${System.getProperty("os.version")}",
        device = "JVM ${System.getProperty("java.version")}",
    )
