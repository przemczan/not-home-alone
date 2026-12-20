package com.nothomealone.location.map

/**
 * The headers a map request for [url] goes with: the session's bearer token to the signed-in server, whose map
 * file, style, fonts and sprites are signed in like any route, and nothing to a hosted provider such as
 * OpenFreeMap, MapTiler or Stadia Maps (docs/location/decisions/0005-maps-and-place-names.md). An origin is
 * matched whole, so `https://family.example` doesn't send the token to `https://family.example.evil`.
 */
fun mapRequestHeaders(
    url: String,
    serverOrigin: String,
    bearerToken: String?,
): Map<String, String> {
    val origin = serverOrigin.trimEnd('/')
    if (bearerToken == null || origin.isEmpty()) return emptyMap()
    val onServer = url == origin || url.startsWith("$origin/") || url.startsWith("$origin?")
    return if (onServer) mapOf("Authorization" to "Bearer $bearerToken") else emptyMap()
}
