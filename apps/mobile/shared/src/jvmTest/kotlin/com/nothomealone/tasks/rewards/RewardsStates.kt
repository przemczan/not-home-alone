package com.nothomealone.tasks.rewards

import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.tasks.rewards.data.PointsEntry
import com.nothomealone.tasks.rewards.data.PointsEntryKind
import com.nothomealone.tasks.rewards.data.PointsHistory
import com.nothomealone.tasks.rewards.data.PointsTotal
import com.nothomealone.tasks.rewards.data.Purchase
import com.nothomealone.tasks.rewards.data.PurchaseStatus
import com.nothomealone.tasks.rewards.data.Reward
import com.nothomealone.tasks.rewards.data.RewardsViewer
import com.nothomealone.tasks.rewards.ui.LoadedRewards
import com.nothomealone.tasks.rewards.ui.PointsHistoryUiState
import com.nothomealone.tasks.rewards.ui.RewardsAround
import com.nothomealone.tasks.rewards.ui.RewardsPeople
import com.nothomealone.tasks.rewards.ui.RewardsUiState
import com.nothomealone.tasks.rewards.ui.childrenFirst
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Instant

/**
 * The points and rewards as their screens' tests and screenshots draw them: a family in Warsaw on Monday 21 December 2026, Anna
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

    val film = Reward("film", "Pick Friday's film", "", 30, active = true, emoji = "🎬")
    val later = Reward("later", "Stay up 30 minutes later", "On a Friday or a Saturday", 40, active = true)
    val iceCream = Reward("ice-cream", "Ice-cream trip", "", 50, active = true, emoji = "🍦")
    val sleepover = Reward("sleepover", "Sleepover with Zosia", "", 120, active = true, emoji = "🛌")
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
    val olasFilm =
        purchase("olas-film", "Pick Friday's film", 30, OLA, PurchaseStatus.Given, "2026-12-04T17:00:00Z").copy(rewardEmoji = "🎬")

    /** Every purchase, as a Parent sees them. */
    val purchases: List<Purchase> = listOf(cinema, screenTime, olasFilm)

    val members: Map<String, Member> =
        listOf(
            Member(ANNA, "Anna", "teal", null, MemberState.Active, MemberRole.Parent),
            Member(OLA, "Ola", "violet", null, MemberState.Active, MemberRole.Child),
            Member(JAN, "Jan", "green", null, MemberState.Active, MemberRole.Child),
            Member(TOMEK, "Tomek", "blue", null, MemberState.Active, MemberRole.Parent),
        ).associateBy(Member::id)

    private fun around(viewer: RewardsViewer) = RewardsAround(viewer, zone = zone, today = LocalDate(2026, 12, 21))

    private fun content(
        totals: List<PointsTotal>,
        rewards: List<Reward>,
        purchases: List<Purchase>,
    ) = LoadState.Content(LoadedRewards(totals, rewards, purchases), loadedAt)

    /** Rewards as Ola sees them: her points, 10 more waiting, the active rewards and her purchases. */
    fun childState(rewards: List<Reward> = shop): RewardsUiState =
        RewardsUiState(
            around = around(child),
            people = RewardsPeople(members, mapOf(OLA to 10)),
            loaded = content(listOf(olaTotal), rewards, purchases.filter { it.memberId == OLA }),
        )

    /** Rewards as Anna sees them: everyone's points, the purchases waiting and every reward. */
    fun parentState(
        rewards: List<Reward> = all,
        purchases: List<Purchase> = this.purchases,
        totals: List<PointsTotal> = this.totals,
    ): RewardsUiState =
        RewardsUiState(
            around = around(parent),
            people = RewardsPeople(members, mapOf(OLA to 10, JAN to 5)),
            loaded = content(totals, rewards, purchases),
        )

    /** A big family with 34 rewards and 12 purchases to hand over, their names long and their numbers high. */
    fun busyState(): RewardsUiState =
        parentState(
            rewards = List(34) { Reward("r$it", "$it. Choose the music in the car for a week", "", 1200 + it, active = it < 30) },
            purchases =
                List(12) {
                    val name = "Sleepover at the grandparents' with a friend"
                    purchase("p$it", name, 1200, JAN, PurchaseStatus.Waiting, "2026-12-19T10:00:00Z")
                },
            totals = totals + List(5) { PointsTotal("x$it", "Aleksandra ${it + 1}", 2480) },
        )

    /** Ola's latest changes, newest first, as a Parent opens them from her total. */
    val olasHistory: List<PointsEntry> =
        listOf(
            entry("e1", PointsEntryKind.TaskApproved, 10, "2026-12-21T08:05:00Z", taskTitle = "Tidy your room"),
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
        entries: List<PointsEntry> = olasHistory,
        hasMore: Boolean = false,
    ): PointsHistoryUiState =
        PointsHistoryUiState(
            around = around(viewer),
            memberId = memberId,
            people = RewardsPeople(members, mapOf(OLA to 10)),
            history = LoadState.Content(PointsHistory(entries, hasMore), loadedAt),
            totals = if (viewer == parent) childrenFirst(totals, RewardsPeople(members)) else listOf(olaTotal),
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
