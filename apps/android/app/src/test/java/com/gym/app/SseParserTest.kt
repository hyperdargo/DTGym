package com.gym.app

import com.gym.app.data.Parse
import com.gym.app.data.SseParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SseParserTest {
    @Test
    fun parsesBackendCoachStream() {
        val lines = listOf(
            """data: {"type":"meta","threadId":"t1","intent":"general","source":"ai"}""", "",
            ": keep-alive", "",
            """data: {"type":"delta","text":"Bench "}""", "",
            """data: {"type":"delta","text":"4x8"}""", "",
            """data: {"type":"done"}""", "",
        )
        val events = SseParser().feed(lines).events.map(Parse::coachEvent)
        assertEquals(listOf("meta", "delta", "delta", "done"), events.map { it.type })
        assertEquals("t1", events[0].threadId)
        assertEquals("Bench 4x8", events.filter { it.type == "delta" }.joinToString("") { it.text.orEmpty() })
    }

    @Test
    fun keepsPartialEventUntilBlankLineAndJoinsMultiLineData() {
        val first = SseParser().feed(listOf("data: a", "data: b"))
        assertTrue(first.events.isEmpty())
        assertEquals(listOf("a\nb"), first.next.feedLine("").events)
    }

    @Test
    fun parsesErrorEvent() {
        val e = Parse.coachEvent("""{"type":"error","error":"The AI coach is temporarily unavailable."}""")
        assertEquals("error", e.type)
        assertEquals("The AI coach is temporarily unavailable.", e.error)
    }
}
