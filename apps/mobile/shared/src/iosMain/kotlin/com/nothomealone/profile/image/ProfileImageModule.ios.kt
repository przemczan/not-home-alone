package com.nothomealone.profile.image

import com.nothomealone.ui.components.CropRect
import org.koin.core.module.Module
import org.koin.dsl.module

internal actual val profileImageModule: Module =
    module {
        single<PhotoProcessor> { NoPhotoProcessor }
    }

/** A stand-in that reads no photo, until "Files, photos, camera and sharing on iOS" (docs/mobile-app/decisions/0033). */
private object NoPhotoProcessor : PhotoProcessor {
    override suspend fun load(photo: PickedPhoto): LoadedPhoto = throw PhotoUnreadableException()

    override suspend fun cropToAvatar(
        photo: PickedPhoto,
        crop: CropRect,
        quarterTurns: Int,
    ): ByteArray = throw PhotoUnreadableException()

    override fun discard(photo: PickedPhoto) = Unit
}
