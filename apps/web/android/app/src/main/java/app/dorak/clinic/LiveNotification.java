package app.dorak.clinic;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.IconCompat;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

/**
 * The patient's place in line as an ongoing notification: a countdown to the turn, the 3-step bar
 * (checked in · waiting room · doctor) and "#3 in line · Room 4B". On Android 16+ it is a promoted
 * Live Update (ProgressStyle with segments and a tracker icon); older versions get the same content as a
 * plain progress notification. Content is the server's LiveContent JSON, the same as the iOS Live Activity.
 */
public final class LiveNotification {

    static final String CHANNEL = "live_queue";
    static final int ID = 4242;
    private static final String PREFS = "dorak_live";
    private static final int BLACK = 0xFF000000, ORANGE = 0xFFFF9500, GREEN = 0xFF34C759, TRACK = 0xFFE5E5EA;

    private LiveNotification() {}

    /** The "Show my turn on the lock screen" setting (on unless the patient turned it off). */
    static void setEnabled(Context c, boolean on) {
        prefs(c).edit().putBoolean("on", on).apply();
        if (!on) end(c);
    }

    static boolean enabled(Context c) {
        return prefs(c).getBoolean("on", true);
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, c.getString(R.string.live_channel), NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription(c.getString(R.string.live_channel_desc));
        ch.setShowBadge(false);
        ch.setSound(null, null); // updates are silent; becoming next / your turn alert once via setOnlyAlertOnce(false)
        c.getSystemService(NotificationManager.class).createNotificationChannel(ch);
    }

    /** Shows or updates the notification. alert = buzz this time (becoming next, your turn). */
    static void show(Context c, JSONObject s, boolean alert) {
        if (!enabled(c)) return;
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        ensureChannel(c);

        String stage = s.optString("stage", "waiting");
        boolean ready = "ready".equals(stage), next = "next".equals(stage);
        int position = s.optInt("position", 0);
        int minutes = s.optInt("minutesLeft", 0);
        int step = Math.max(0, Math.min(2, s.optInt("step", 0)));
        long eta = s.optLong("etaEpoch", 0);
        String room = s.optString("room", "");
        String floor = s.optString("floor", "");
        String doctor = s.optString("doctorName", "");
        String place = floor.isEmpty() ? room : room + " · " + floor;
        int color = ready ? GREEN : next ? ORANGE : BLACK;

        String title = ready ? c.getString(R.string.live_ready) : next ? c.getString(R.string.live_next)
            : c.getString(R.string.live_turn_in, minutes);
        String line = ready ? c.getString(R.string.live_ready_body, doctor, place)
            : c.getString(R.string.live_in_line, position) + " · " + place;

        Intent open = new Intent(c, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        // three equal segments, filled up to the current step; the tracker sits inside the current one
        List<NotificationCompat.ProgressStyle.Segment> segments = new ArrayList<>();
        for (int i = 0; i < 3; i++) segments.add(new NotificationCompat.ProgressStyle.Segment(100).setColor(i <= step ? color : TRACK));
        NotificationCompat.ProgressStyle progress = new NotificationCompat.ProgressStyle()
            .setStyledByProgress(false)
            .setProgressSegments(segments)
            .setProgress(ready ? 300 : step * 100 + 50)
            .setProgressTrackerIcon(IconCompat.createWithResource(c, R.drawable.ic_stat_dorak));

        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_dorak)
            .setColor(color)
            .setContentTitle(title)
            .setContentText(line)
            .setSubText(doctor)
            .setContentIntent(tap)
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(!alert)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(alert ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_DEFAULT)
            .setStyle(progress)
            .setRequestPromotedOngoing(true)
            .setShortCriticalText(ready ? c.getString(R.string.live_now) : c.getString(R.string.live_min, minutes));
        if (!ready && eta > System.currentTimeMillis()) b.setWhen(eta).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true);

        NotificationManagerCompat.from(c).notify(ID, b.build());
    }

    static void end(Context c) {
        NotificationManagerCompat.from(c).cancel(ID);
    }
}
