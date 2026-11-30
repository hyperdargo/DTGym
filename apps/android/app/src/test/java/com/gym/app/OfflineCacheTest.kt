package com.gym.app

import com.gym.app.data.ApiException
import com.gym.app.data.OfflineCache
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.io.File
import java.io.IOException
import java.nio.file.Files

class OfflineCacheTest {
    private fun file(): File = File(Files.createTempDirectory("offline").toFile(), "exercises.json")

    @Test fun usesTheLastGoodAnswerWhenTheNetworkIsDown() = runBlocking {
        val cache = OfflineCache(file())
        assertEquals("fresh", cache.fetch({ "fresh" }) { it })
        assertEquals("fresh", cache.fetch({ throw IOException("no signal") }) { it })
    }

    @Test fun rethrowsWhenNothingIsSaved() {
        val cache = OfflineCache(file())
        assertThrows(IOException::class.java) { runBlocking { cache.fetch({ throw IOException("no signal") }) { it } } }
    }

    @Test fun neverHidesARealServerAnswer() {
        val cache = OfflineCache(file())
        runBlocking { cache.fetch({ "old" }) { it } }
        assertThrows(ApiException::class.java) { runBlocking { cache.fetch({ throw ApiException(401, "Invalid or expired session") }) { it } } }
    }

    @Test fun worksWithoutAFile() = runBlocking {
        assertEquals(3, OfflineCache(null).fetch({ "abc" }) { it.length })
    }
}
