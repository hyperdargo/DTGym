package com.gym.app.wellness

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.gym.app.R
import com.gym.app.ui.MainActivity
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * Local water reminders. Prefs come from the server (synced when Home loads) and are kept in
 * SharedPreferences, so alarms keep firing offline and are restored after a reboot.
 */
object WaterReminder {
    private const val STORE = "water_reminder"
    private const val CHANNEL = "water"
    const val ACTION = "com.gym.app.WATER_REMINDER"

    fun load(context: Context): WaterPrefs {
        val p = context.getSharedPreferences(STORE, Context.MODE_PRIVATE)
        if (!p.contains("enabled")) return WaterPrefs.DEFAULT
        return WaterPrefs.parse(
            p.getBoolean("enabled", true),
            p.getInt("everyMin", 90),
            p.getString("start", null) ?: "08:00",
            p.getString("end", null) ?: "21:00",
        )
    }

    /** Saves the server prefs and reschedules. [lastDrinkAt] restarts the countdown. */
    fun sync(context: Context, prefs: WaterPrefs, goalReached: Boolean, lastDrinkAt: Instant?) {
        context.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit()
            .putBoolean("enabled", prefs.enabled)
            .putInt("everyMin", prefs.everyMin)
            .putString("start", prefs.start.toString())
            .putString("end", prefs.end.toString())
            .putString("goalReachedOn", if (goalReached) LocalDate.now().toString() else "")
            .apply()
        schedule(context, prefs, lastDrinkAt)
    }

    fun goalReachedToday(context: Context): Boolean =
        context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString("goalReachedOn", "") == LocalDate.now().toString()

    fun schedule(context: Context, prefs: WaterPrefs = load(context), lastDrinkAt: Instant? = null) {
        val alarms = context.getSystemService(AlarmManager::class.java) ?: return
        val pending = pendingIntent(context)
        alarms.cancel(pending)
        val next = WaterSchedule.nextAt(Instant.now(), ZoneId.systemDefault(), prefs, lastDrinkAt) ?: return
        // Inexact is fine for a nudge and needs no exact-alarm permission.
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.toEpochMilli(), pending)
    }

    fun notify(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        nm.createNotificationChannel(NotificationChannel(CHANNEL, context.getString(R.string.water_channel), NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(
            context, 1,
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE,
        )
        val n = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Time for water")
            .setContentText("A glass now keeps you on track for today's goal.")
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        // Without the notification permission this is a no-op.
        if (NotificationManagerCompat.from(context).areNotificationsEnabled()) {
            try { NotificationManagerCompat.from(context).notify(4201, n) } catch (_: SecurityException) { }
        }
    }

    private fun pendingIntent(context: Context): PendingIntent = PendingIntent.getBroadcast(
        context, 0,
        Intent(context, WaterReminderReceiver::class.java).setAction(ACTION),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
}
