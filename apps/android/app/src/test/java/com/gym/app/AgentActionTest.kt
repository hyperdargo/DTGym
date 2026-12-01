package com.gym.app

import com.gym.app.data.Parse
import com.gym.app.ui.screens.agentStatusText
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AgentActionTest {
    private val item = """{"id":"a1","tool":"log_water","summary":"Log 500 ml of water","effect":"write","status":"proposed","autoApplied":false,"canUndo":false,"error":null}"""

    @Test
    fun `the final done event carries the coach's changes`() {
        val done = Parse.coachEvent("""{"type":"done","reply":{"content":"Ready.","action":{"type":"agent_actions","items":[$item]}}}""")
        assertEquals("done", done.type)
        val a = done.agent!!.single()
        assertEquals("a1", a.id)
        assertEquals("Log 500 ml of water", a.summary)
        assertEquals("proposed", a.status)
        assertNull(a.error)
    }

    @Test
    fun `chat history keeps the cards and other actions are not agent changes`() {
        val applied = item.replace("\"proposed\"", "\"applied\"").replace("\"canUndo\":false", "\"canUndo\":true").replace("\"autoApplied\":false", "\"autoApplied\":true")
        val msg = Parse.chatMessage(JSONObject("""{"role":"assistant","content":"Done","meta":{"action":{"type":"agent_actions","items":[$applied]}}}"""))
        val a = msg.agent!!.single()
        assertTrue(a.canUndo)
        assertEquals("Done (auto)", agentStatusText(a))
        assertNull(Parse.agentActions(JSONObject("""{"type":"schedule_change","overrideIds":["x"]}""")))
        assertNull(Parse.agentActions(JSONObject("""{"type":"agent_actions","items":[]}""")))
    }

    @Test
    fun `a failed change shows why`() {
        val failed = Parse.agentAction(JSONObject(item.replace("\"proposed\"", "\"failed\"").replace("\"error\":null", "\"error\":\"Turn on the food log first\"")))
        assertEquals("Couldn't do it: Turn on the food log first", agentStatusText(failed))
    }
}
