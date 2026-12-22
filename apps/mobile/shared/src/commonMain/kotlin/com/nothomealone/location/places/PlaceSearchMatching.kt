package com.nothomealone.location.places

import com.nothomealone.location.map.LatLng
import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * [text] as a search compares it: lower-case, with accents removed letter by letter ("Puławska" as "pulawska").
 */
fun foldForSearch(text: String): String = buildString(text.length) { text.forEach { append(foldLetter(it.lowercaseChar())) } }

private fun foldLetter(letter: Char): Char = FOLDED[letter] ?: letter

private val FOLDED: Map<Char, Char> =
    listOf(
        "ąàáâãäåā" to 'a',
        "ćçčĉ" to 'c',
        "ďđ" to 'd',
        "ęèéêëěē" to 'e',
        "ìíîïī" to 'i',
        "ł" to 'l',
        "ńñňņ" to 'n',
        "óòôõöøō" to 'o',
        "ř" to 'r',
        "śšş" to 's',
        "ťţ" to 't',
        "ùúûüůū" to 'u',
        "ýÿ" to 'y',
        "źżž" to 'z',
    ).flatMap { (letters, plain) -> letters.map { it to plain } }.toMap()

/** Whether [text] holds [query], accents and case aside: "pulawska" finds "Puławska". */
fun matchesSearch(
    text: String,
    query: String,
): Boolean = foldForSearch(text).contains(foldForSearch(query).trim())

/** The distance between [from] and [to] on the ground, in metres. */
fun distanceMetres(
    from: LatLng,
    to: LatLng,
): Double {
    val dLat = radians(to.latitude - from.latitude)
    val dLon = radians(to.longitude - from.longitude)
    val a = sin(dLat / 2) * sin(dLat / 2) + cos(radians(from.latitude)) * cos(radians(to.latitude)) * sin(dLon / 2) * sin(dLon / 2)
    return 2 * EARTH_RADIUS_METRES * asin(sqrt(a))
}

private fun radians(degrees: Double): Double = degrees * PI / HALF_TURN_DEGREES

private const val EARTH_RADIUS_METRES = 6_371_000.0
private const val HALF_TURN_DEGREES = 180.0
