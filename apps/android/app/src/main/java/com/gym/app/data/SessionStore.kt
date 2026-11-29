package com.gym.app.data

import android.content.Context

/** Holds only the member's own backend session token (never a provider key). */
class SessionStore(context: Context) {
    private val prefs = context.getSharedPreferences("session", Context.MODE_PRIVATE)

    val token: String? get() = prefs.getString(KEY, null)

    fun save(token: String) = prefs.edit().putString(KEY, token).apply()

    fun clear() = prefs.edit().remove(KEY).apply()

    private companion object {
        const val KEY = "token"
    }
}
