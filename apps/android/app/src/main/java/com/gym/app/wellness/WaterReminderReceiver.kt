package com.gym.app.wellness

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.time.Instant
import java.time.ZoneId

/** Shows a reminder inside the member's window (unless today's goal is met) and books the next one. */
class WaterReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val prefs = WaterReminder.load(context)
        val due = intent.action == WaterReminder.ACTION &&
            WaterSchedule.inWindow(Instant.now(), ZoneId.systemDefault(), prefs) &&
            !WaterReminder.goalReachedToday(context)
        if (due) WaterReminder.notify(context)
        WaterReminder.schedule(context, prefs)
    }
}
