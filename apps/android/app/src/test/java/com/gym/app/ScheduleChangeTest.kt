package com.gym.app

import com.gym.app.data.Parse
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The sick-day conversation: the coach proposes rest today + shift, then "i approve so shift it" applies it. */
class ScheduleChangeTest {
    private val changes = """[
        {"date":"2026-11-30","dayName":"Monday","rest":true,"title":"Rest day","was":"Chest & Triceps"},
        {"date":"2026-12-01","dayName":"Tuesday","rest":false,"title":"Chest & Triceps","was":"Back & Biceps"},
        {"date":"2026-12-02","dayName":"Wednesday","rest":false,"title":"Back & Biceps","was":null}
    ]"""

    @Test
    fun parsesTheProposalFromTheCoachStream() {
        val e = Parse.coachEvent("""{"type":"meta","threadId":"t1","intent":"schedule_change","source":"recorded",
            "action":{"type":"schedule_change","status":"proposed","overrideIds":["a","b","c"],"sick":true,"changes":$changes}}""")
        val offer = e.schedule!!
        assertEquals(listOf("a", "b", "c"), offer.ids)
        assertEquals("proposed", offer.status)
        assertTrue(offer.sick)
        assertEquals(listOf(true, false, false), offer.changes.map { it.rest })
        assertEquals("Chest & Triceps", offer.changes[1].title)
        assertNull(offer.changes[2].was)
        assertNull(e.dayOverride)
    }

    @Test
    fun approvalInChatArrivesAlreadyApplied() {
        val m = Parse.chatMessage(JSONObject("""{"role":"assistant","content":"Done. Your schedule is updated","meta":{"source":"recorded",
            "action":{"type":"schedule_change","status":"applied","overrideIds":["a","b","c"],"sick":true,"changes":$changes}}}"""))
        assertEquals("applied", m.schedule!!.status)
        assertEquals(3, m.schedule!!.changes.size)
    }

    @Test
    fun otherActionsAndEmptyChangesAreNotScheduleCards() {
        assertNull(Parse.scheduleChange(JSONObject("""{"type":"day_override","overrideId":"x","date":"2026-12-06","dayName":"Sunday","title":"Chest"}""")))
        assertNull(Parse.scheduleChange(JSONObject("""{"type":"schedule_change","status":"proposed","overrideIds":[],"changes":[]}""")))
        assertNull(Parse.scheduleChange(null))
    }
}
