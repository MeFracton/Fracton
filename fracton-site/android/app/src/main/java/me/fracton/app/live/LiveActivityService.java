package me.fracton.app.live;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.provider.Settings;

import java.util.ArrayList;
import java.util.List;

import me.fracton.app.MainActivity;
import me.fracton.app.R;

/**
 * Keeps "what's active" visible outside the app: an ongoing notification
 * (promoted to a Live Update on Android 16, with a status-bar chip and phase
 * progress) and, when turned on, the floating widget while Fracton is in the
 * background. Runs only while something is active and stops itself after.
 */
public class LiveActivityService extends Service {
    static final String CHANNEL = "live_activity";
    static final int NOTIFICATION_ID = 4711;
    public static final String EXTRA_PATH = "me.fracton.app.OPEN_PATH";
    private static final String PREFS = "fracton_live_activity";
    private static final String KEY_STATE = "state";
    private static final String ACTION_SHOW_WIDGET = "me.fracton.app.live.SHOW_WIDGET";
    private static final long TICK_MS = 30_000;

    private static LiveActivityService running;
    private static boolean appVisible = true;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable tick = this::refresh;
    private LiveState state = new LiveState();
    private LiveWidget widget;
    /** The person closed the widget; it comes back next time they leave the app. */
    private boolean widgetDismissed;

    // ------------------------------------------------------------ Entry points

    static void update(Context context, String json) {
        prefs(context).edit().putString(KEY_STATE, json).apply();
        if (running != null) {
            running.load();
            return;
        }
        Intent intent = new Intent(context, LiveActivityService.class);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent);
            else context.startService(intent);
        } catch (Exception ignored) {
            // Android refuses to start foreground services from the background;
            // the next update while the app is open starts it.
        }
    }

    static void stop(Context context) {
        prefs(context).edit().remove(KEY_STATE).apply();
        if (running != null) running.stopSelf();
    }

    /** Called by MainActivity as it comes to the front or leaves it. */
    public static void setAppVisible(boolean visible) {
        appVisible = visible;
        if (running == null) return;
        if (visible) running.widgetDismissed = false;
        running.refresh();
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // ------------------------------------------------------------ Lifecycle

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        widget = new LiveWidget(this, new LiveWidget.Listener() {
            @Override
            public void onOpen(String href) {
                startActivity(openIntent(href));
            }

            @Override
            public void onDismiss() {
                widgetDismissed = true;
                refresh();
            }
        });
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL, "Active now", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("What's active from your journal, with the phase and time left.");
            channel.setShowBadge(false);
            getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_SHOW_WIDGET.equals(intent.getAction())) widgetDismissed = false;
        state = LiveState.parse(prefs(this).getString(KEY_STATE, null));
        long now = System.currentTimeMillis();
        List<LiveState.Item> active = state.active(now);
        // startForeground must always be called after startForegroundService.
        Notification notification = buildNotification(active.isEmpty() ? placeholder() : active, now);
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception exception) {
            stopSelf();
            return START_NOT_STICKY;
        }
        refresh();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(tick);
        if (widget != null) widget.hide();
        if (running == this) running = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void load() {
        state = LiveState.parse(prefs(this).getString(KEY_STATE, null));
        refresh();
    }

    private void refresh() {
        handler.removeCallbacks(tick);
        long now = System.currentTimeMillis();
        List<LiveState.Item> active = state.active(now);
        if (active.isEmpty() || (!state.notification && !state.widget)) {
            prefs(this).edit().remove(KEY_STATE).apply();
            stopSelf();
            return;
        }
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        manager.notify(NOTIFICATION_ID, buildNotification(active, now));
        boolean showWidget = state.widget && !appVisible && !widgetDismissed && canDrawOverlays();
        if (showWidget) widget.show(state, active, now);
        else widget.hide();
        handler.postDelayed(tick, TICK_MS);
    }

    private boolean canDrawOverlays() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this);
    }

    // ------------------------------------------------------------ Notification

    private List<LiveState.Item> placeholder() {
        List<LiveState.Item> list = new ArrayList<>();
        LiveState.Item item = new LiveState.Item();
        long now = System.currentTimeMillis();
        item.name = "Fracton";
        item.dose = "";
        item.color = state.accent;
        item.href = "/journal/";
        item.experience = "";
        item.bounds = new long[]{now - 1, now, now, now, now + 1};
        list.add(item);
        return list;
    }

    Intent openIntent(String href) {
        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        intent.putExtra(EXTRA_PATH, href);
        return intent;
    }

    private Notification.Builder builder() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL)
                : new Notification.Builder(this);
    }

    @SuppressWarnings("deprecation")
    private Notification buildNotification(List<LiveState.Item> active, long now) {
        LiveState.Item main = active.get(0);
        String href = LiveState.hrefFor(active);
        PendingIntent open = PendingIntent.getActivity(this, href.hashCode(), openIntent(href),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String phase = main.phaseAt(now);
        long left = main.endsAt() - now;
        int more = active.size() - 1;
        String next = main.nextAt(now);
        String text = (next.isEmpty() ? "" : next + " · ") + "ends around " + LiveState.clock(main.endsAt())
                + (more > 0 ? " · +" + more + " more" : "");

        StringBuilder details = new StringBuilder();
        for (LiveState.Item item : active) {
            if (details.length() > 0) details.append('\n');
            details.append(item.name);
            if (!item.dose.isEmpty()) details.append(" (").append(item.dose).append(')');
            details.append(" · ").append(item.phaseAt(now));
            String itemNext = item.nextAt(now);
            if (!itemNext.isEmpty()) details.append(" · ").append(itemNext);
        }

        // The lock screen gets a version without substance names.
        Notification publicVersion = builder()
                .setSmallIcon(R.drawable.ic_stat_active)
                .setContentTitle("Active now")
                .setContentText("Ends around " + LiveState.clock(main.endsAt()))
                .setColor(main.color)
                .build();

        Notification.Builder builder = builder()
                .setSmallIcon(R.drawable.ic_stat_active)
                .setContentTitle(main.name + " · " + phase)
                .setContentText(text)
                .setContentIntent(open)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setShowWhen(true)
                .setWhen(main.endsAt())
                .setUsesChronometer(true)
                .setColor(main.color)
                .setCategory(Notification.CATEGORY_PROGRESS)
                .setVisibility(state.lockScreenNames ? Notification.VISIBILITY_PUBLIC : Notification.VISIBILITY_PRIVATE);
        if (!state.lockScreenNames) builder.setPublicVersion(publicVersion);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) builder.setChronometerCountDown(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        }

        if (state.widget && widgetDismissed) {
            Intent show = new Intent(this, LiveActivityService.class).setAction(ACTION_SHOW_WIDGET);
            PendingIntent showIntent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? PendingIntent.getForegroundService(this, 1, show, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
                    : PendingIntent.getService(this, 1, show, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            builder.addAction(new Notification.Action.Builder(null, "Show widget", showIntent).build());
        }

        long total = Math.max(1, main.bounds[4] - main.bounds[0]);
        if (Build.VERSION.SDK_INT >= 36) {
            // Android 16 Live Update: phase segments with progress, promoted to
            // the status bar chip and the top of the shade.
            List<Notification.ProgressStyle.Segment> segments = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                int length = (int) Math.max(0, (main.bounds[i + 1] - main.bounds[i]) / 1000);
                if (length > 0) segments.add(new Notification.ProgressStyle.Segment(length).setColor(main.color));
            }
            Notification.ProgressStyle style = new Notification.ProgressStyle()
                    .setStyledByProgress(true)
                    .setProgressSegments(segments)
                    .setProgress((int) Math.max(0, Math.min(total, now - main.bounds[0]) / 1000));
            builder.setStyle(style);
            Bundle extras = new Bundle();
            extras.putBoolean("android.requestPromotedOngoing", true);
            builder.addExtras(extras);
            try {
                Notification.Builder.class.getMethod("setShortCriticalText", String.class)
                        .invoke(builder, main.bounds.length > 0 ? shortNext(main, now) : LiveState.shortSpan(left));
            } catch (Exception ignored) {
                // Older Android 16 builds: the chip shows the chronometer instead.
            }
        } else {
            builder.setStyle(new Notification.BigTextStyle().bigText(details.toString()));
            builder.setProgress(1000, (int) (1000 * Math.max(0, Math.min(1, (now - main.bounds[0]) / (double) total))), false);
        }
        return builder.build();
    }

    /** The status-bar chip: time until the next phase, e.g. "1h 20m". */
    private static String shortNext(LiveState.Item item, long now) {
        for (int i = 0; i < 4; i++) {
            if (now >= item.bounds[i] && now < item.bounds[i + 1]) return LiveState.eta(item.bounds[i + 1] - now);
        }
        return LiveState.eta(item.endsAt() - now);
    }

    static int withAlpha(int color, int alpha) {
        return Color.argb(alpha, Color.red(color), Color.green(color), Color.blue(color));
    }
}
