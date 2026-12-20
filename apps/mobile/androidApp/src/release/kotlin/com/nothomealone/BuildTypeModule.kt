package com.nothomealone

import org.koin.core.module.Module
import org.koin.dsl.module

/**
 * What differs on the release build: nothing. The debug build's module puts the location measuring log in
 * place of the platform module's journal (docs/location/measuring.md); a release build keeps the default.
 */
val buildTypeModule: Module = module { }
