package com.gym.app

import com.gym.app.data.ApiClient
import com.gym.app.data.ApiException
import com.gym.app.data.MemoryTokenStore
import com.gym.app.data.SESSION_EXPIRED_MESSAGE
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.io.IOException
import java.util.Collections

/** A fake gym server: answers each request from a handler, and records what was asked. */
private class FakeServer(val handle: (Request, String?) -> Pair<Int, String>) {
    val calls: MutableList<String> = Collections.synchronizedList(mutableListOf())
    val client: OkHttpClient = OkHttpClient.Builder().addInterceptor(Interceptor { chain ->
        val req = chain.request()
        val body = req.body?.let { b -> Buffer().also { b.writeTo(it) }.readUtf8() }
        calls += req.url.encodedPath
        val (code, json) = handle(req, body)
        val type = if (json.startsWith("data:")) "text/event-stream" else "application/json"
        Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(code).message("x").header("Content-Type", type)
            .body(json.toResponseBody(type.toMediaType())).build()
    }).build()
}

private const val EXPIRED = """{"success":false,"error":"Your session has expired. Please sign in again.","code":"session_expired"}"""
private fun ok(data: String) = """{"success":true,"data":$data}"""
private fun Request.bearer() = header("Authorization")

class SessionRefreshTest {
    private fun refreshedServer(): FakeServer = FakeServer { req, _ ->
        when {
            req.url.encodedPath == "/api/auth/refresh" -> 200 to ok("""{"token":"access-2","refreshToken":"refresh-2"}""")
            req.bearer() == "Bearer access-2" -> 200 to ok("""{"ok":true}""")
            else -> 401 to EXPIRED
        }
    }

    @Test
    fun expiredAccessTokenIsRefreshedSilentlyAndRetried() = runBlocking {
        val server = refreshedServer()
        val store = MemoryTokenStore("access-1", "refresh-1")
        val api = ApiClient("https://gym.test", store, http = server.client)

        val data = api.get("/api/water/today") as JSONObject
        assertTrue(data.getBoolean("ok"))
        assertEquals(listOf("/api/water/today", "/api/auth/refresh", "/api/water/today"), server.calls)
        assertEquals("access-2", store.token)
        assertEquals("refresh-2", store.refreshToken)
        assertFalse(api.sessionExpired.value)
    }

    @Test
    fun theCoachStreamRefreshesToo() = runBlocking {
        val server = FakeServer { req, _ ->
            when {
                req.url.encodedPath == "/api/auth/refresh" -> 200 to ok("""{"token":"access-2","refreshToken":"refresh-2"}""")
                req.bearer() == "Bearer access-2" -> 200 to "data: {\"type\":\"done\",\"threadId\":\"t1\"}\n\n"
                else -> 401 to EXPIRED
            }
        }
        val api = ApiClient("https://gym.test", MemoryTokenStore("access-1", "refresh-1"), http = server.client)
        api.coachStream("hi", null).toList()
        assertEquals(listOf("/api/coach/chat/stream", "/api/auth/refresh", "/api/coach/chat/stream"), server.calls)
    }

    @Test
    fun callsFailingTogetherShareOneRefresh() = runBlocking {
        val server = refreshedServer()
        val api = ApiClient("https://gym.test", MemoryTokenStore("access-1", "refresh-1"), http = server.client)
        listOf("/a", "/b", "/c", "/d").map { async(kotlinx.coroutines.Dispatchers.IO) { api.get(it) } }.awaitAll()
        assertEquals(1, server.calls.count { it == "/api/auth/refresh" })
    }

    @Test
    fun refusedRefreshClearsTheSessionAndAsksForSignIn() = runBlocking {
        val server = FakeServer { _, _ -> 401 to EXPIRED }
        val store = MemoryTokenStore("access-1", "refresh-1")
        val api = ApiClient("https://gym.test", store, http = server.client)
        try {
            api.coachStream("hi", null).toList()
            fail("expected the session to end")
        } catch (e: ApiException) {
            assertEquals(401, e.status)
            assertEquals(SESSION_EXPIRED_MESSAGE, e.message)
        }
        assertTrue(api.sessionExpired.value)
        assertNull(store.token)
        assertNull(store.refreshToken)
        assertFalse(api.signedIn)
    }

    @Test
    fun anOldTokenWithoutRefreshGoesStraightToSignIn() = runBlocking {
        val server = FakeServer { _, _ -> 401 to EXPIRED }
        val api = ApiClient("https://gym.test", MemoryTokenStore("legacy-12h-token", null), http = server.client)
        runCatching { api.me() }
        assertEquals(listOf("/api/me"), server.calls)
        assertTrue(api.sessionExpired.value)
    }

    @Test
    fun aNetworkErrorDuringRefreshKeepsTheMemberSignedIn() = runBlocking {
        val server = FakeServer { req, _ ->
            if (req.url.encodedPath == "/api/auth/refresh") throw IOException("no signal") else 401 to EXPIRED
        }
        val store = MemoryTokenStore("access-1", "refresh-1")
        val api = ApiClient("https://gym.test", store, http = server.client)
        assertTrue(runCatching { api.get("/api/me") }.exceptionOrNull() is IOException)
        assertFalse(api.sessionExpired.value)
        assertEquals("refresh-1", store.refreshToken)
    }

    @Test
    fun wrongPasswordIsNotAnExpiredSession() = runBlocking {
        val server = FakeServer { _, _ -> 401 to """{"success":false,"error":"Email or password is incorrect.","code":"unauthorized"}""" }
        val api = ApiClient("https://gym.test", MemoryTokenStore(), http = server.client)
        val err = runCatching { api.login("a@b.c", "nope") }.exceptionOrNull()
        assertEquals("Email or password is incorrect.", err?.message)
        assertFalse(api.sessionExpired.value)
    }

    @Test
    fun signInAsksForAndStoresARefreshToken() = runBlocking {
        var sent: JSONObject? = null
        val server = FakeServer { _, body ->
            sent = JSONObject(body!!)
            200 to ok("""{"token":"a","refreshToken":"r","user":{}}""")
        }
        val store = MemoryTokenStore()
        ApiClient("https://gym.test", store, http = server.client).login("a@b.c", "pw")
        assertTrue(sent!!.getBoolean("refresh"))
        assertEquals("a", store.token)
        assertEquals("r", store.refreshToken)
    }
}
