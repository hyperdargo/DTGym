package com.gym.app.data

import android.content.Context

/** Where the backend session lives. Only our own backend's tokens, never a provider key. */
interface TokenStore {
    val token: String?
    val refreshToken: String?
    fun save(token: String, refreshToken: String?)
    fun clear()
}

/**
 * App-private storage (MODE_PRIVATE, and the app opts out of backup), so other apps and cloud
 * backups never see the tokens. The refresh token is what keeps the member signed in for weeks.
 */
class SessionStore(context: Context) : TokenStore {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)

    override val token: String? get() = prefs.getString(KEY, null)
    override val refreshToken: String? get() = prefs.getString(REFRESH_KEY, null)

    /** commit(), not apply(): a refresh must be on disk before the old refresh token is forgotten. */
    override fun save(token: String, refreshToken: String?) {
        prefs.edit().putString(KEY, token).apply { if (refreshToken != null) putString(REFRESH_KEY, refreshToken) else remove(REFRESH_KEY) }.commit()
    }

    override fun clear() {
        prefs.edit().remove(KEY).remove(REFRESH_KEY).commit()
    }

    private companion object {
        const val KEY = "token"
        const val REFRESH_KEY = "refresh"
    }
}

/** For tests and previews. */
class MemoryTokenStore(override var token: String? = null, override var refreshToken: String? = null) : TokenStore {
    override fun save(token: String, refreshToken: String?) {
        this.token = token
        this.refreshToken = refreshToken
    }

    override fun clear() {
        token = null
        refreshToken = null
    }
}
