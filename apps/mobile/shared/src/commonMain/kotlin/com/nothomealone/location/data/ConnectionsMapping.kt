package com.nothomealone.location.data

import com.nothomealone.api.models.GetOwnConnectionsChoice200Response
import com.nothomealone.api.models.GetPlacesForConnections200ResponseMembersInnerPlacesInner

internal fun GetOwnConnectionsChoice200Response.toConnectionsChoice(): ConnectionsChoice {
    val toldByPlace = told.orEmpty().associate { it.placeId to it.state.toToldOfPlace() }
    return ConnectionsChoice(
        mayKnow = mayKnow,
        withoutSharing = whileNobodySees ?: withoutSharing,
        parentDecides = decidedBy == GetOwnConnectionsChoice200Response.DecidedBy.parent,
        connections = connections.map { it.name },
        places = places.map { TickedPlace(it.name, toldByPlace[it.id]) },
        unknownBecause = unknownBecause?.toUnknownBecause(),
    )
}

private fun GetPlacesForConnections200ResponseMembersInnerPlacesInner.State.toToldOfPlace(): ToldOfPlace =
    when (this) {
        GetPlacesForConnections200ResponseMembersInnerPlacesInner.State.at -> ToldOfPlace.At
        GetPlacesForConnections200ResponseMembersInnerPlacesInner.State.notMinusAt -> ToldOfPlace.NotAt
        GetPlacesForConnections200ResponseMembersInnerPlacesInner.State.unknown -> ToldOfPlace.Unknown
    }

private fun GetOwnConnectionsChoice200Response.UnknownBecause.toUnknownBecause(): UnknownBecause =
    when (this) {
        GetOwnConnectionsChoice200Response.UnknownBecause.noMinusPlaceMinusTicked -> UnknownBecause.NoPlaceTicked
        GetOwnConnectionsChoice200Response.UnknownBecause.viewMinusOnly -> UnknownBecause.ViewOnly
        GetOwnConnectionsChoice200Response.UnknownBecause.notMinusSharing -> UnknownBecause.NotSharing
        GetOwnConnectionsChoice200Response.UnknownBecause.noMinusApp -> UnknownBecause.NoApp
        GetOwnConnectionsChoice200Response.UnknownBecause.appMinusTooMinusOld -> UnknownBecause.AppTooOld
        GetOwnConnectionsChoice200Response.UnknownBecause.waitingMinusForMinusPhone -> UnknownBecause.WaitingForPhone
        GetOwnConnectionsChoice200Response.UnknownBecause.locationMinusOff -> UnknownBecause.LocationOff
        GetOwnConnectionsChoice200Response.UnknownBecause.noMinusRecentMinusPosition -> UnknownBecause.NoRecentPosition
    }
