package com.nothomealone.links

import io.ktor.http.decodeURLPart
import io.ktor.http.parseQueryString

/**
 * A web path of the app, such as a notification's link `/calendar/events/e1?at=2026-12-15`: its [path] as
 * given, its decoded [segments] and its [query]. Only a path on the member's own server is one.
 */
data class AppLink(
    val path: String,
    val segments: List<String>,
    val query: Map<String, String>,
) {
    /** Whether the link is [prefix], such as `/tasks`, or under it. */
    fun isUnder(prefix: String): Boolean {
        val own = segmentsOf(prefix)
        return segments.size >= own.size && segments.subList(0, own.size) == own
    }

    /** The segments after [prefix], as `[t1]` of `/tasks/t1` under `/tasks`. */
    fun segmentsAfter(prefix: String): List<String> = segments.drop(segmentsOf(prefix).size)

    companion object {
        /** [link] as an app path; null for anything else, such as a full URL or `//host/…`. */
        fun parse(link: String): AppLink? {
            if (!link.startsWith("/") || link.startsWith("//") || link.contains('\\')) return null
            val pathPart = link.substringBefore('#').substringBefore('?')
            val queryPart = link.substringBefore('#').substringAfter('?', "")
            val segments = runCatching { segmentsOf(pathPart).map { it.decodeURLPart() } }.getOrNull() ?: return null
            val query = parseQueryString(queryPart).entries().associate { (name, values) -> name to values.firstOrNull().orEmpty() }
            return AppLink(path = link, segments = segments, query = query)
        }

        private fun segmentsOf(path: String): List<String> = path.split('/').filter { it.isNotEmpty() }
    }
}
