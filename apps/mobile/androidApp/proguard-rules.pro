# Release classes are renamed. Stack traces are decoded with the release's mapping, which the bundle
# carries for Play, so frames need their line numbers.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Ktor's debugger detector reaches for JVM management classes Android does not have; it is never
# called on Android (Ktor's own documented rule).
-dontwarn java.lang.management.ManagementFactory
-dontwarn java.lang.management.RuntimeMXBean
