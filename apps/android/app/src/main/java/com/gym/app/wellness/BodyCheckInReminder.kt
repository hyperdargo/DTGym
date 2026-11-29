package com.gym.app.wellness

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.gym.app.R
import com.gym.app.data.BodyCheckIn
import com.gym.app.ui.MainActivity
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * Weekly weigh-in nudge. Only scheduled while body tracking is on (synced when Home loads); one
 * notification per due week, never inside the member's quiet hours. Off = alarm cancelled.
 */
object BodyCheckInReminder {
    private const val STORE = "body_checkin"
    private const val CHANNEL = "body_checkin"
    const val ACTION = "com.gym.app.BODY_CHECKIN"

    fun sync(context: Context, c: BodyCheckIn) {
        val p = context.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit()
        if (!c.consent || c.nextDue == null) {
            p.clear().apply()
            cancel(context)
            return
        }
        p.putString("nextDue", c.nextDue.toString()).putString("quietStart", c.quietStart).putString("quietEnd", c.quietEnd).apply()
        schedule(context)
    }

    fun schedule(context: Context) {
        val p = context.getSharedPreferences(STORE, Context.MODE_PRIVATE)
        val due = p.getString("nextDue", null)?.let { runCatching { LocalDate.parse(it) }.getOrNull() } ?: return
        val at = BodyCheckInSchedule.nextAt(Instant.now(), ZoneId.systemDefault(), due, p.getString("quietStart", null), p.getString("quietEnd", null))
        val alarms = context.getSystemService(AlarmManager::class.java) ?: return
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at.toEpochMilli(), pending(context))
    }

    private fun cancel(context: Context) {
        context.getSystemService(AlarmManager::class.java)?.cancel(pending(context))
    }

    /** Fires at most once per due date; the next sync from the server books the following week. */
    fun onAlarm(context: Context) {
        val p = context.getSharedPreferences(STORE, Context.MODE_PRIVATE)
        val due = p.getString("nextDue", null) ?: return
        if (p.getString("notifiedFor", null) == due) return
        val now = java.time.LocalTime.now()
        if (BodyCheckInSchedule.inQuiet(now, p.getString("quietStart", null), p.getString("quietEnd", null))) { schedule(context); return }
        notify(context)
        p.edit().putString("notifiedFor", due).apply()
    }

    private fun notify(context: Context) {
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Weekly check-in", NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(context, 2, Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
        val n = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Weekly check-in")
            .setContentText("Log your weight and your coach will tune your next workout. Skip any week you like.")
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        if (NotificationManagerCompat.from(context).areNotificationsEnabled()) {
            try { NotificationManagerCompat.from(context).notify(4202, n) } catch (_: SecurityException) { }
        }
    }

    private fun pending(context: Context): PendingIntent = PendingIntent.getBroadcast(
        context, 1,
        Intent(context, BodyCheckInReceiver::class.java).setAction(ACTION),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )
}

class BodyCheckInReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == BodyCheckInReminder.ACTION) BodyCheckInReminder.onAlarm(context)
        else BodyCheckInReminder.schedule(context) // after reboot
    }
}
