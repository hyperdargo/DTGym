package com.gym.app

import android.app.Application
import com.gym.app.data.ApiClient
import com.gym.app.data.SessionStore
import com.gym.app.playback.OfflineStore
import com.gym.app.wellness.WaterReminder

/** Manual DI root. Only the backend base URL is configured; no AI or YouTube credential exists in the app. */
class GymApplication : Application() {
    lateinit var session: SessionStore
        private set
    lateinit var api: ApiClient
        private set
    lateinit var offline: OfflineStore
        private set

    override fun onCreate() {
        super.onCreate()
        session = SessionStore(this)
        api = ApiClient(BuildConfig.API_BASE_URL, session)
        offline = OfflineStore(filesDir, api)
        // keep the local water-reminder alarm booked (it survives app updates this way)
        WaterReminder.schedule(this)
        com.gym.app.wellness.BodyCheckInReminder.schedule(this)
    }
}
