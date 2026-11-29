package com.gym.app.data

/**
 * Incremental parser for the backend's `text/event-stream` (lines of `data: <json>` separated by a
 * blank line). Immutable: each call returns the completed payloads and the next parser state.
 */
data class SseParser(private val pending: List<String> = emptyList()) {
    data class Step(val events: List<String>, val next: SseParser)

    fun feedLine(line: String): Step {
        if (line.isEmpty()) {
            if (pending.isEmpty()) return Step(emptyList(), this)
            return Step(listOf(pending.joinToString("\n")), SseParser())
        }
        if (!line.startsWith("data:")) return Step(emptyList(), this) // comments, event:, id:
        val value = line.removePrefix("data:").removePrefix(" ")
        return Step(emptyList(), SseParser(pending + value))
    }

    fun feed(lines: List<String>): Step = lines.fold(Step(emptyList(), this)) { acc, line ->
        val step = acc.next.feedLine(line)
        Step(acc.events + step.events, step.next)
    }
}
