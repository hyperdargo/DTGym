package com.gym.app.data

import java.io.File
import java.io.IOException

/**
 * Remembers the last good server answer in a file so a screen still works with no signal.
 * Falls back only on network failures; a real server answer (like 401) is never hidden.
 */
class OfflineCache(private val file: File?) {
    suspend fun <T> fetch(load: suspend () -> String, parse: (String) -> T): T {
        val text = try {
            load().also { write(it) }
        } catch (e: IOException) {
            if (e is ApiException) throw e
            read() ?: throw e
        }
        return parse(text)
    }

    private fun write(text: String) {
        val f = file ?: return
        runCatching {
            f.parentFile?.mkdirs()
            val tmp = File(f.path + ".tmp")
            tmp.writeText(text)
            if (!tmp.renameTo(f)) { f.writeText(text); tmp.delete() }
        }
    }

    private fun read(): String? = runCatching { file?.takeIf { it.isFile }?.readText() }.getOrNull()
}
