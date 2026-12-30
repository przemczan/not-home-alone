package com.nothomealone.location.data

import com.nothomealone.api.apis.DefaultApi
import com.nothomealone.api.models.AddLocationPlace201Response
import com.nothomealone.api.models.AddLocationPlaceRequest
import com.nothomealone.api.models.ChangeLocationPlace200Response
import com.nothomealone.api.models.ChangeLocationPlaceRequest
import com.nothomealone.api.models.ChangeLocationSharing200Response
import com.nothomealone.api.models.ChangeLocationSharing200ResponseTemporarySharesInner
import com.nothomealone.api.models.ChangeLocationSharingRequest
import com.nothomealone.api.models.ChangeLocationSwitchRequest
import com.nothomealone.api.models.ChangeLocationSwitchRequestOneOf
import com.nothomealone.api.models.ChangeLocationSwitchRequestOneOf1
import com.nothomealone.api.models.ChangeLocationSwitchRequestOneOf2
import com.nothomealone.api.models.CreateTemporaryShare201Response
import com.nothomealone.api.models.GetLocationHistory200ResponsePositionsInner
import com.nothomealone.api.models.GetLocationMap200Response
import com.nothomealone.api.models.GetLocationMap200ResponseStyleAnyOf
import com.nothomealone.api.models.GetLocationMap200ResponseStyleAnyOf1
import com.nothomealone.api.models.GetLocationPlaceAlerts200Response
import com.nothomealone.api.models.GetLocationPlaceAlerts200ResponseAlertsInner
import com.nothomealone.api.models.GetLocationSharing200Response
import com.nothomealone.api.models.GetLocationSharing200ResponseTemporarySharesInner
import com.nothomealone.api.models.ListLocationMembers200ResponseMembersInner
import com.nothomealone.api.models.ListLocationMembers200ResponseMembersInnerLatest
import com.nothomealone.api.models.ListLocationMembers200ResponseMembersInnerLatestPlaceName
import com.nothomealone.api.models.ListLocationMembers200ResponseMembersInnerLatestPlaceNameOneOf
import com.nothomealone.api.models.ListLocationMembers200ResponseMembersInnerLatestPlaceNameOneOf1
import com.nothomealone.api.models.ListLocationPlaces200ResponsePlacesInner
import com.nothomealone.api.models.SearchLocationAddresses200Response
import com.nothomealone.api.models.SearchLocationAddresses200ResponseResultsInner
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapSource
import com.nothomealone.location.map.MapStyle
import com.nothomealone.members.Member
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlin.time.Instant

/** What the server says of one member on the caller's map, before the family list names them. */
internal data class MemberLocation(
    val memberId: String,
    val sharing: SharingState,
    val pausedUntil: Instant?,
    val latest: LatestPosition?,
    val isYou: Boolean,
)

internal fun ListLocationMembers200ResponseMembersInner.toMemberLocation(): MemberLocation =
    MemberLocation(
        memberId = memberId,
        sharing =
            when (state) {
                ListLocationMembers200ResponseMembersInner.State.sharing -> SharingState.Sharing
                ListLocationMembers200ResponseMembersInner.State.paused -> SharingState.Paused
                ListLocationMembers200ResponseMembersInner.State.notMinusSharing -> SharingState.NotSharing
                ListLocationMembers200ResponseMembersInner.State.locationMinusOff -> SharingState.LocationOff
            },
        pausedUntil = pausedUntil,
        latest = latest?.toLatestPosition(),
        isYou = isYou,
    )

private fun ListLocationMembers200ResponseMembersInnerLatest.toLatestPosition(): LatestPosition =
    LatestPosition(
        position = LatLng(latitude, longitude),
        accuracyMeters = accuracyM,
        recordedAt = recordedAt,
        batteryPercent = batteryPercent?.toInt(),
        moving = moving,
        placeName = placeName?.toPlaceName(),
        silentAtRest = silentAtRest == true,
    )

private fun ListLocationMembers200ResponseMembersInnerLatestPlaceName.toPlaceName(): PlaceName? =
    when (val name = actualInstance) {
        is ListLocationMembers200ResponseMembersInnerLatestPlaceNameOneOf -> PlaceName.AtPlace(name.name, name.placeId)
        is ListLocationMembers200ResponseMembersInnerLatestPlaceNameOneOf1 -> PlaceName.Near(name.road, name.area)
        else -> null
    }

/**
 * The members on the caller's map, each named from [members], the caller among them: a member the family list
 * doesn't know yet waits for it to load again.
 */
internal fun membersOnMapOf(
    locations: List<MemberLocation>,
    members: List<Member>,
): List<MemberOnMap> {
    val byId = members.associateBy { it.id }
    return locations.mapNotNull { location ->
        byId[location.memberId]?.let { member ->
            MemberOnMap(member, location.sharing, location.pausedUntil, location.latest, location.isYou)
        }
    }
}

internal fun GetLocationHistory200ResponsePositionsInner.toPathPoint(): PathPoint =
    PathPoint(position = LatLng(latitude, longitude), accuracyMeters = accuracyM, recordedAt = recordedAt)

/** The map as the server describes it, with the [serverOrigin] and [bearerToken] its own requests go with. */
internal fun GetLocationMap200Response.toFamilyMapSpec(
    serverOrigin: String,
    bearerToken: String?,
): FamilyMapSpec =
    FamilyMapSpec(
        source =
            when (source) {
                GetLocationMap200Response.Source.mapMinusFile -> MapSource.MapFile
                GetLocationMap200Response.Source.openfreemap -> MapSource.OpenFreeMap
                GetLocationMap200Response.Source.maptiler -> MapSource.MapTiler
                GetLocationMap200Response.Source.stadia -> MapSource.Stadia
            },
        // A map that isn't ready has nothing to draw, whatever style it names.
        style = style?.actualInstance?.takeIf { ready }?.toMapStyle(),
        attribution = attribution,
        googleMapsInPlayApp = googleMapsInPlayApp,
        serverOrigin = serverOrigin,
        bearerToken = bearerToken,
    )

private fun Any.toMapStyle(): MapStyle? =
    when (this) {
        is GetLocationMap200ResponseStyleAnyOf -> MapStyle.Url(url)
        is GetLocationMap200ResponseStyleAnyOf1 -> MapStyle.Document(JsonObject(document.mapValues { it.value ?: JsonNull }).toString())
        else -> null
    }

internal fun MapFlavor.toApiFlavor(): DefaultApi.FlavorGetLocationMap =
    when (this) {
        MapFlavor.Light -> DefaultApi.FlavorGetLocationMap.light
        MapFlavor.Dark -> DefaultApi.FlavorGetLocationMap.dark
    }

internal fun GetLocationSharing200Response.toSharingSettings(): SharingSettings =
    SharingSettings(
        shareWith = shareWith,
        pausedUntil = pausedUntil,
        stopped = stopped,
        temporaryShares = temporaryShares.map { it.toTemporaryShare() },
        checkInRecipients = checkInRecipients,
        historyDays = historyDays,
        decidesOwnLocation = decidesOwnLocation,
        membersWithAccess = membersWithAccess.toSet(),
        location = location?.toLocationSwitch(),
    )

private fun GetLocationSharing200Response.Location.toLocationSwitch(): LocationSwitch =
    when (this) {
        GetLocationSharing200Response.Location.on -> LocationSwitch.On
        GetLocationSharing200Response.Location.paused -> LocationSwitch.Paused
        GetLocationSharing200Response.Location.off -> LocationSwitch.Off
    }

private fun GetLocationSharing200ResponseTemporarySharesInner.toTemporaryShare(): TemporaryShare =
    TemporaryShare(id, memberIds, from, until)

/** The settings a change answers with, the same as a load's. */
internal fun ChangeLocationSharing200Response.toSharingSettings(): SharingSettings =
    SharingSettings(
        shareWith = shareWith,
        pausedUntil = pausedUntil,
        stopped = stopped,
        temporaryShares = temporaryShares.map { it.toTemporaryShare() },
        checkInRecipients = checkInRecipients,
        historyDays = historyDays,
        decidesOwnLocation = decidesOwnLocation,
        membersWithAccess = membersWithAccess.toSet(),
        location = location?.toLocationSwitch(),
    )

private fun ChangeLocationSharing200Response.Location.toLocationSwitch(): LocationSwitch =
    when (this) {
        ChangeLocationSharing200Response.Location.on -> LocationSwitch.On
        ChangeLocationSharing200Response.Location.paused -> LocationSwitch.Paused
        ChangeLocationSharing200Response.Location.off -> LocationSwitch.Off
    }

private fun ChangeLocationSharing200ResponseTemporarySharesInner.toTemporaryShare(): TemporaryShare =
    TemporaryShare(id, memberIds, from, until)

internal fun CreateTemporaryShare201Response.toTemporaryShare(): TemporaryShare = TemporaryShare(id, memberIds, from, until)

internal fun SharingChange.toRequest(): ChangeLocationSharingRequest =
    ChangeLocationSharingRequest(
        shareWith = shareWith,
        pausedUntil = pausedUntil,
        stopped = stopped,
        checkInRecipients = checkInRecipients,
    )

internal fun LocationSwitchChange.toRequest(): ChangeLocationSwitchRequest =
    ChangeLocationSwitchRequest(
        when (this) {
            is LocationSwitchChange.On -> {
                ChangeLocationSwitchRequestOneOf(
                    to = ChangeLocationSwitchRequestOneOf.To.on,
                    shareWith = shareWith,
                    temporaryShareIds = temporaryShareIds,
                    mayKnow = integrationsMayKnow,
                )
            }

            is LocationSwitchChange.Paused -> {
                ChangeLocationSwitchRequestOneOf1(ChangeLocationSwitchRequestOneOf1.To.paused, until)
            }

            LocationSwitchChange.Off -> {
                ChangeLocationSwitchRequestOneOf2(ChangeLocationSwitchRequestOneOf2.To.off)
            }
        },
    )

internal fun ListLocationPlaces200ResponsePlacesInner.toPlace(): Place =
    Place(id, name, LatLng(latitude, longitude), radiusM.toInt(), createdBy, placeIconOf(icon.value), connectionsMayKnow)

internal fun AddLocationPlace201Response.toPlace(): Place =
    Place(id, name, LatLng(latitude, longitude), radiusM.toInt(), createdBy, placeIconOf(icon.value), connectionsMayKnow)

internal fun ChangeLocationPlace200Response.toPlace(): Place =
    Place(id, name, LatLng(latitude, longitude), radiusM.toInt(), createdBy, placeIconOf(icon.value), connectionsMayKnow)

internal fun PlaceDraft.toAddRequest(): AddLocationPlaceRequest =
    AddLocationPlaceRequest(
        name = name,
        latitude = centre.latitude,
        longitude = centre.longitude,
        radiusM = radiusMeters,
        icon = AddLocationPlaceRequest.Icon.entries.first { it.value == icon.wireValue },
    )

internal fun PlaceDraft.toChangeRequest(): ChangeLocationPlaceRequest =
    ChangeLocationPlaceRequest(
        name = name,
        latitude = centre.latitude,
        longitude = centre.longitude,
        radiusM = radiusMeters,
        icon = ChangeLocationPlaceRequest.Icon.entries.first { it.value == icon.wireValue },
    )

/** The icon's key on the wire, as packages/contracts names it. */
internal val PlaceIcon.wireValue: String
    get() =
        when (this) {
            PlaceIcon.Pin -> "pin"
            PlaceIcon.Home -> "home"
            PlaceIcon.FamilyHome -> "family-home"
            PlaceIcon.School -> "school"
            PlaceIcon.Work -> "work"
            PlaceIcon.Sport -> "sport"
            PlaceIcon.Swimming -> "swimming"
            PlaceIcon.Shopping -> "shopping"
        }

/** The icon named [wireValue]; the pin for one this app doesn't know yet. */
internal fun placeIconOf(wireValue: String): PlaceIcon = PlaceIcon.entries.firstOrNull { it.wireValue == wireValue } ?: PlaceIcon.Pin

internal fun SearchLocationAddresses200Response.toOutcome(): AddressSearchOutcome.Found =
    AddressSearchOutcome.Found(
        source =
            when (source) {
                SearchLocationAddresses200Response.Source.mapMinusFile -> AddressSearchSource.MapFile
                SearchLocationAddresses200Response.Source.maptiler -> AddressSearchSource.MapTiler
                SearchLocationAddresses200Response.Source.stadia -> AddressSearchSource.Stadia
                null -> null
            },
        results = results.map { it.toAddressResult() },
    )

private fun SearchLocationAddresses200ResponseResultsInner.toAddressResult(): AddressResult =
    AddressResult(
        name = name,
        area = area,
        kind =
            when (kind) {
                SearchLocationAddresses200ResponseResultsInner.Kind.address -> AddressKind.Address
                SearchLocationAddresses200ResponseResultsInner.Kind.street -> AddressKind.Street
                SearchLocationAddresses200ResponseResultsInner.Kind.area -> AddressKind.Area
                SearchLocationAddresses200ResponseResultsInner.Kind.school -> AddressKind.School
                SearchLocationAddresses200ResponseResultsInner.Kind.nurseryMinusSchool -> AddressKind.NurserySchool
                SearchLocationAddresses200ResponseResultsInner.Kind.sport -> AddressKind.Sport
                SearchLocationAddresses200ResponseResultsInner.Kind.swimmingMinusPool -> AddressKind.SwimmingPool
                SearchLocationAddresses200ResponseResultsInner.Kind.shop -> AddressKind.Shop
                SearchLocationAddresses200ResponseResultsInner.Kind.place -> AddressKind.Place
            },
        position = LatLng(latitude, longitude),
    )

internal fun GetLocationPlaceAlerts200ResponseAlertsInner.toPlaceAlert(): PlaceAlert = PlaceAlert(placeId, memberId, onArrive, onLeave)

/** The caller's whole list of alerts, as `PUT /place-alerts` takes it. */
internal fun List<PlaceAlert>.toAlertsRequest(): GetLocationPlaceAlerts200Response =
    GetLocationPlaceAlerts200Response(
        map { GetLocationPlaceAlerts200ResponseAlertsInner(it.placeId, it.memberId, it.onArrive, it.onLeave) },
    )
