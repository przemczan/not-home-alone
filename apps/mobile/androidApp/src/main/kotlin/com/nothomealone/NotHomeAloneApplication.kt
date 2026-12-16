package com.nothomealone

import android.app.Application
import com.nothomealone.di.initKoin
import com.nothomealone.platform.androidAppInfo

class NotHomeAloneApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        initKoin(androidAppInfo(this, BuildConfig.VERSION_NAME, BuildConfig.FLAVOR))
    }
}
