package com.nothomealone.store

import androidx.compose.ui.geometry.Offset
import com.nothomealone.location.map.LatLng

/**
 * The made-up town the store's family map shows, so no real street or home is on it: its water, green, streets and
 * houses in metres from its middle, x to the east and y to the south.
 */
internal object MadeUpTown {
    enum class StreetKind { Major, Minor, Path }

    class Street(
        val name: String?,
        val kind: StreetKind,
        val points: List<Offset>,
        /** Where its name stands, as shares of its length; more than one on a long street. */
        val nameAt: List<Float> = listOf(0.5f),
    )

    /** One house, as wide as its street side. */
    class House(
        val corners: List<Offset>,
    )

    const val RIVER_WIDTH = 74f
    const val RIVER_NAME = "Willow River"
    val river = line(280, -1000, 262, -700, 296, -460, 318, -220, 272, 40, 284, 290, 350, 520, 380, 1000)

    val park = line(-248, 158, -120, 163, 0, 176, -2, 320, -16, 470, -130, 474, -238, 462, -246, 300)
    const val PARK_NAME = "Linden Park"
    val parkNameAt = Offset(-186f, 200f)
    val pond = line(-92, 372, -62, 356, -36, 372, -34, 402, -58, 420, -90, 408)
    val schoolGrounds = line(118, 78, 212, 60, 206, 180, 216, 308, 122, 314)
    val square = line(8, -292, 84, -296, 88, -236, 14, -232)
    const val SQUARE_NAME = "Market\nSquare"
    val squareNameAt = Offset(48f, -264f)

    val streets =
        listOf(
            path(-246, 162, -190, 260, -120, 330, -16, 340),
            path(-120, 330, -130, 474),
            path(-120, 330, -110, 250, -60, 172),
            path(210, -1000, 200, -700, 234, -460, 258, -220, 212, 40, 222, 290, 290, 520, 320, 1000),
            minor("Hill Street", -400, -1000, -395, -525, -390, -322, -385, -106, -390, 157, -400, 500, at = listOf(0.4f)),
            minor("Orchard Street", -275, -1000, -260, -530, -270, -315, -250, -90, -255, 158, at = listOf(0.9f)),
            minor("Rose Lane", -150, -547, -145, -307, -130, -75, at = listOf(0.34f)),
            minor("Elm Lane", 90, -1000, 100, -532, 105, -307, 110, -69, 118, 182, 110, 494, at = listOf(0.664f)),
            minor("Church Lane", -500, -520, -260, -530, -150, -547, -45, -560, 100, -532, 228, -540, at = listOf(0.35f, 0.75f)),
            minor("Garden Street", -500, -330, -270, -315, -145, -307, -20, -300, 105, -307, 248, -330, at = listOf(0.4f)),
            minor("Meadow Way", -500, -205, -388, -205, -260, -200),
            minor(null, -138, -195, -10, -180, 108, -185, 254, -200),
            minor(null, -200, -420, -148, -425),
            minor(null, -32, -420, 102, -418),
            minor(null, 6, 60, 116, 62, 212, 40),
            minor("Park Street", -500, 160, -255, 158, -120, 163, 8, 176, at = listOf(0.72f)),
            minor(null, -253, 35, -128, 45, 4, 48),
            minor(null, -128, 45, -120, 163),
            minor("Mill Street", -2, 322, 114, 326, 224, 318),
            minor(null, -240, 470, -245, 700, -250, 1000),
            minor(null, 110, 494, 120, 720, 110, 1000),
            minor("Cooper Street", -500, 620, -243, 612, -25, 618, 115, 612, 300, 600),
            minor(null, 420, -1000, 400, -600, 430, -117, 400, 200, 440, 500),
            major("Mill Road", -500, 520, -240, 470, -10, 480, 110, 494, 220, 500, 340, 510, 520, 530, at = listOf(0.35f)),
            major("Station Road", -500, -120, -250, -90, 0, -60, 110, -69, 246, -90, 320, -104, 520, -130, at = listOf(0.67f)),
            major("High Street", -60, -1000, -45, -560, -20, -300, 0, -60, 10, 200, -10, 480, -40, 1000, at = listOf(0.5f)),
        )

    val home = Offset(-196f, -146f)
    val school = Offset(166f, 176f)
    val pool = Offset(172f, -262f)
    val byTheMarket = Offset(-12f, -190f)
    val inThePark = Offset(-90f, 232f)
    val bigBuildings =
        listOf(
            // The school, the swimming pool and the station by the river.
            line(134, 140, 194, 132, 198, 160, 164, 165, 168, 214, 142, 217),
            line(138, -284, 206, -288, 209, -238, 141, -234),
            line(134, -46, 196, -54, 199, -28, 137, -20),
        )

    /** The houses along the streets, each on its own free plot. */
    val houses: List<House> = MadeUpHouses(this).build()

    /** A spot of the town as the app knows spots: where degrees are the same length both ways, far from any real street. */
    fun latLng(spot: Offset) = LatLng(latitude = -spot.y / METRES_PER_DEGREE, longitude = spot.x / METRES_PER_DEGREE)

    fun spot(at: LatLng) = Offset((at.longitude * METRES_PER_DEGREE).toFloat(), (-at.latitude * METRES_PER_DEGREE).toFloat())

    private const val METRES_PER_DEGREE = 111_320.0

    private fun line(vararg numbers: Int): List<Offset> = numbers.toList().chunked(2) { (x, y) -> Offset(x.toFloat(), y.toFloat()) }

    private fun path(vararg numbers: Int) = Street(null, StreetKind.Path, line(*numbers))

    private fun minor(
        name: String?,
        vararg numbers: Int,
        at: List<Float> = listOf(0.5f),
    ) = Street(name, StreetKind.Minor, line(*numbers), at)

    private fun major(
        name: String,
        vararg numbers: Int,
        at: List<Float>,
    ) = Street(name, StreetKind.Major, line(*numbers), at)
}
