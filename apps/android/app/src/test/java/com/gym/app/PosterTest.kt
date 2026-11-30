package com.gym.app

import com.gym.app.data.PosterCache
import com.gym.app.data.PosterParse
import com.gym.app.ui.components.posterFileName
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.file.Files

class PosterTest {
    private fun json(image: JSONObject? = null) = JSONObject()
        .put("exerciseId", "ex-1")
        .put("svg", "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"10\" height=\"10\"/>")
        .put("alt", "How to do Plank: Lift the body.")
        .put("content", JSONObject()
            .put("title", "Plank")
            .put("setup", JSONArray(listOf("Forearms down.", "")))
            .put("steps", JSONArray(listOf("Lift the body.", "Hold.")))
            .put("breathing", "Keep breathing.")
            .put("mistakes", JSONArray(listOf("Hips sagging.")))
            .put("safety", "Stop when form breaks."))
        .put("image", image ?: JSONObject.NULL)

    @Test fun parsesThePosterAndATextVersion() {
        val v = PosterParse.view(json())
        assertEquals("ex-1", v.exerciseId)
        assertEquals(listOf("Forearms down."), v.setup)
        assertEquals(listOf("Lift the body.", "Hold."), v.steps)
        assertNull(v.imagePath)
        assertTrue(v.asText.contains("1. Lift the body.\n2. Hold."))
        assertTrue(v.asText.contains("Safety: Stop when form breaks."))
    }

    @Test fun onlyFollowsUploadedImagesOnThisGymsApi() {
        val ours = PosterParse.view(json(JSONObject().put("url", "/api/exercises/ex-1/poster/image").put("updatedAt", "2026-11-30T09:00:00Z")))
        assertEquals("/api/exercises/ex-1/poster/image", ours.imagePath)
        val other = PosterParse.view(json(JSONObject().put("url", "https://evil.example/x.png")))
        assertNull(other.imagePath)
    }

    @Test fun cachesPostersForOfflineUse() {
        val dir = Files.createTempDirectory("posters").toFile()
        val cache = PosterCache(dir)
        assertNull(cache.read("ex-1"))
        cache.write("ex-1", json())
        cache.writeImage("ex-1", byteArrayOf(1, 2, 3))
        assertEquals("Plank", PosterParse.view(cache.read("ex-1")!!).title)
        assertEquals(listOf<Byte>(1, 2, 3), cache.readImage("ex-1")!!.toList())
        assertNull(cache.read("../ex-2"))
        assertTrue(dir.listFiles()!!.all { it.name.matches(Regex("p[0-9a-f]+\\d+\\.(json|img)")) })
        dir.deleteRecursively()
    }

    @Test fun namesSharedFilesAfterTheExercise() {
        assertEquals("farmer-s-walk-dtgym-poster.png", posterFileName("Farmer's Walk"))
        assertEquals("exercise-dtgym-poster.png", posterFileName("  "))
    }
}
