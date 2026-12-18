package com.nothomealone.tasks.rewards

import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import com.nothomealone.tasks.rewards.data.PointsEntry
import com.nothomealone.tasks.rewards.data.PointsEntryKind
import com.nothomealone.tasks.rewards.data.PointsHistory
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.tasks.rewards.data.Purchase
import com.nothomealone.tasks.rewards.data.PurchaseStatus
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.data.RewardsViewer
import com.nothomealone.tasks.rewards.ui.PointsHistoryUiState
import com.nothomealone.tasks.rewards.ui.RewardsUiState
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/**
 * The points and rewards as their screens' tests and screenshots draw them: design 9.5's family in Warsaw, Anna
 * ([ANNA]) a Parent, Ola ([OLA]) her daughter with 45 points and 10 more waiting for approval, Jan and Tomek.
 */
object RewardsStates {
    const val ANNA = "m1"
    const val OLA = "m2"
    const val JAN = "m3"
    const val TOMEK = "m4"

    val zone: TimeZone = TimeZone.of("Europe/Warsaw")
    val loadedAt: Instant = Instant.parse("2026-12-21T11:00:00Z")

    val parent: RewardsViewer = RewardsViewer(ANNA, MemberRole.Parent)
    val child: RewardsViewer = RewardsViewer(OLA, MemberRole.Child)

    val film = Reward("film", "Pick Friday's film", "", 30, active = true)
    val later = Reward("later", "Stay up 30 minutes later", "", 40, active = true)
    val iceCream = Reward("ice-cream", "Ice-cream trip", "", 50, active = true)
    val sleepover = Reward("sleepover", "Sleepover with Zosia", "", 120, active = true)
    val dessert = Reward("dessert", "Extra dessert", "", 15, active = false)

    /** The active rewards, as the server lists them to Ola. */
    val shop: List<Reward> = listOf(film, later, iceCream, sleepover)

    /** Every reward, as a Parent sees them, the switched-off one too. */
    val all: List<Reward> = shop + dessert

    val olaTotal = PointsTotal(OLA, "Ola", 45)
    val totals: List<PointsTotal> =
        listOf(PointsTotal(ANNA, "Anna", 40), olaTotal, PointsTotal(JAN, "Jan", 30), PointsTotal(TOMEK, "Tomek", 12))

    val screenTime = purchase("screen-time", "Extra screen time", 25, OLA, PurchaseStatus.Waiting, "2026-12-12T15:00:00Z")
    val cinema = purchase("cinema", "Trip to the cinema", 60, JAN, PurchaseStatus.Waiting, "2026-12-19T10:00:00Z")
    val olasFilm = purchase("olas-film", "Pick Friday's film", 30, OLA, PurchaseStatus.Given, "2026-12-04T17:00:00Z")

    /** Every purchase, as a Parent sees them. */
    val purchases: List<Purchase> = listOf(cinema, screenTime, olasFilm)

    /** Design 9.5 as Ola sees it: her total, 10 points waiting, the active rewards and her purchases. */
    fun childState(): RewardsUiState =
        RewardsUiState(
            viewer = child,
            zone = zone,
            totals = LoadState.Content(listOf(olaTotal), loadedAt),
            rewards = LoadState.Content(shop, loadedAt),
            purchases = LoadState.Content(purchases.filter { it.memberId == OLA }, loadedAt),
            waitingPoints = 10,
        )

    /** Design 9.5 as Anna sees it: everyone's totals, the purchases waiting and every reward. */
    fun parentState(): RewardsUiState =
        RewardsUiState(
            viewer = parent,
            zone = zone,
            totals = LoadState.Content(totals, loadedAt),
            rewards = LoadState.Content(all, loadedAt),
            purchases = LoadState.Content(purchases, loadedAt),
        )

    /** Ola's latest changes, newest first, as a Parent opens them from her total. */
    val olasHistory: List<PointsEntry> =
        listOf(
            entry("e1", PointsEntryKind.TaskApproved, 10, "2026-12-20T18:00:00Z", taskTitle = "Tidy your room"),
            entry("e2", PointsEntryKind.ByHand, -5, "2026-12-18T09:00:00Z", reason = "Left the bike in the rain"),
            entry("e3", PointsEntryKind.RewardBought, -25, "2026-12-12T15:00:00Z", rewardName = "Extra screen time", by = OLA),
            entry("e4", PointsEntryKind.ByHand, 15, "2026-12-10T19:30:00Z", reason = "Helped with the shopping"),
            entry("e5", PointsEntryKind.ApprovalUndone, -5, "2026-12-08T08:00:00Z", taskTitle = "Feed the cat"),
            entry("e6", PointsEntryKind.RewardRefunded, 20, "2026-12-06T12:00:00Z", rewardName = "Board game night", by = ANNA),
            entry("e7", PointsEntryKind.TaskApproved, 5, "2026-12-05T18:00:00Z", taskTitle = "Feed the cat"),
        )

    fun historyState(
        viewer: RewardsViewer = parent,
        memberId: String = OLA,
        hasMore: Boolean = false,
    ): PointsHistoryUiState =
        PointsHistoryUiState(
            viewer = viewer,
            zone = zone,
            memberId = memberId,
            history = LoadState.Content(PointsHistory(olasHistory, hasMore), loadedAt),
            totals = if (viewer == parent) totals else listOf(olaTotal),
        )

    private fun purchase(
        id: String,
        name: String,
        points: Int,
        memberId: String,
        status: PurchaseStatus,
        boughtAt: String,
    ) = Purchase(id, id, name, points, memberId, status, Instant.parse(boughtAt), null, null)

    @Suppress("LongParameterList")
    private fun entry(
        id: String,
        kind: PointsEntryKind,
        amount: Int,
        at: String,
        taskTitle: String? = null,
        rewardName: String? = null,
        reason: String? = null,
        by: String = ANNA,
    ) = PointsEntry(id, OLA, kind, amount, reason, taskId = null, taskTitle, rewardName, by, Instant.parse(at))
}
