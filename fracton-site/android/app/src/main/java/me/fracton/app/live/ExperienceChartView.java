package me.fracton.app.live;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.DashPathEffect;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.view.View;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.TimeZone;

/**
 * The app's experience chart (experience-chart.ts) drawn natively: one summed
 * curve per substance with a light fill, dotted phase changes, dose dots, a
 * time axis, and for live-logged doses the past/future split with the elapsed
 * time above "now".
 */
public class ExperienceChartView extends View {
    private static final long MINUTE = 60_000L;
    private static final long[] STEPS = {
            10 * MINUTE, 15 * MINUTE, 30 * MINUTE, 60 * MINUTE, 120 * MINUTE,
            180 * MINUTE, 240 * MINUTE, 360 * MINUTE, 720 * MINUTE,
    };

    private final float density;
    private final Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint grid = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint axis = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint labels = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint dotted = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint badgeText = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private final RectF rect = new RectF();

    private List<LiveState.ChartLine> lines = new ArrayList<>();
    private long now;
    private int surface;

    public ExperienceChartView(Context context) {
        super(context);
        density = context.getResources().getDisplayMetrics().density;
        line.setStyle(Paint.Style.STROKE);
        line.setStrokeWidth(2.5f * density);
        line.setStrokeJoin(Paint.Join.ROUND);
        line.setStrokeCap(Paint.Cap.ROUND);
        fill.setStyle(Paint.Style.FILL);
        grid.setStrokeWidth(Math.max(1f, density));
        axis.setStrokeWidth(Math.max(1f, density));
        labels.setTextSize(10 * context.getResources().getDisplayMetrics().scaledDensity);
        labels.setTextAlign(Paint.Align.CENTER);
        dotted.setStyle(Paint.Style.STROKE);
        dotted.setStrokeWidth(Math.max(1f, density));
        dotted.setPathEffect(new DashPathEffect(new float[] { 1.5f * density, 2.5f * density }, 0));
        badgeText.setColor(Color.WHITE);
        badgeText.setTextSize(10 * context.getResources().getDisplayMetrics().scaledDensity);
        badgeText.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        badgeText.setTextAlign(Paint.Align.CENTER);
    }

    public void set(List<LiveState.ChartLine> lines, long now, int surface, int border, int text, int muted) {
        this.lines = lines;
        this.now = now;
        this.surface = surface;
        axis.setColor(border);
        grid.setColor(Color.argb(20, Color.red(text), Color.green(text), Color.blue(text)));
        labels.setColor(muted);
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        long minT = Long.MAX_VALUE;
        long maxT = Long.MIN_VALUE;
        float highest = 0f;
        boolean anyLive = false;
        for (LiveState.ChartLine item : lines) {
            if (item.times.length > 0) {
                minT = Math.min(minT, item.times[0]);
                maxT = Math.max(maxT, item.times[item.times.length - 1]);
            }
            for (long t : item.doseTimes) {
                minT = Math.min(minT, t);
                maxT = Math.max(maxT, t);
            }
            for (float v : item.values) highest = Math.max(highest, v);
            if (item.liveAt(now)) anyLive = true;
        }
        if (minT == Long.MAX_VALUE || maxT <= minT) return;
        float yMax = Math.max(1f, highest) * 1.25f;

        float left = 10 * density;
        float right = getWidth() - 10 * density;
        float top = (anyLive ? 30 : 12) * density;
        float bottom = getHeight() - 28 * density;
        if (right <= left || bottom <= top) return;
        float plotW = right - left;
        float plotH = bottom - top;
        final long start = minT;
        final long span = maxT - minT;

        // Time grid and labels, one label per ~64dp like the app.
        int split = Math.max(2, Math.min(8, (int) Math.floor(getWidth() / density / 64)));
        long step = STEPS[STEPS.length - 1];
        for (long candidate : STEPS) {
            if (span / candidate <= split) { step = candidate; break; }
        }
        TimeZone zone = TimeZone.getDefault();
        long offset = zone.getOffset(minT);
        long tick = ((minT + offset + step - 1) / step) * step - offset;
        float lastLabelRight = -Float.MAX_VALUE;
        Calendar calendar = Calendar.getInstance();
        for (; tick <= maxT; tick += step) {
            float x = left + plotW * (tick - start) / (float) span;
            canvas.drawLine(x, top, x, bottom, grid);
            calendar.setTimeInMillis(tick);
            String label = String.format(java.util.Locale.ROOT, "%02d:%02d", calendar.get(Calendar.HOUR_OF_DAY), calendar.get(Calendar.MINUTE));
            float half = labels.measureText(label) / 2f;
            if (x - half < lastLabelRight + 4 * density || x - half < 0 || x + half > getWidth()) continue;
            canvas.drawText(label, x, bottom + 16 * density, labels);
            lastLabelRight = x + half;
        }
        canvas.drawLine(left, bottom, right, bottom, axis);

        for (LiveState.ChartLine item : lines) {
            if (item.times.length < 2) continue;
            int color = item.color;
            dotted.setColor(withAlpha(color, 64));
            for (long phase : item.phases) {
                float x = left + plotW * (phase - start) / (float) span;
                canvas.drawLine(x, top, x, bottom, dotted);
            }
            boolean live = item.liveAt(now);
            if (live) {
                drawSeries(canvas, item, Long.MIN_VALUE, now, color, 0.15f, 1f, left, plotW, bottom, plotH, start, span, yMax);
                drawSeries(canvas, item, now, Long.MAX_VALUE, color, 0.05f, 0.35f, left, plotW, bottom, plotH, start, span, yMax);
            } else {
                drawSeries(canvas, item, Long.MIN_VALUE, Long.MAX_VALUE, color, 0.15f, 1f, left, plotW, bottom, plotH, start, span, yMax);
            }
        }

        // Dose dots, then "now" on top.
        for (LiveState.ChartLine item : lines) {
            for (int i = 0; i < item.doseTimes.length; i++) {
                float x = left + plotW * (item.doseTimes[i] - start) / (float) span;
                float y = bottom - plotH * item.doseValues[i] / yMax;
                circle(canvas, x, y, 4.5f * density, item.doseScaled[i] ? item.color : surface, item.color);
            }
        }
        for (LiveState.ChartLine item : lines) {
            if (!item.liveAt(now)) continue;
            float x = left + plotW * (now - start) / (float) span;
            float y = bottom - plotH * item.valueAt(now) / yMax;
            circle(canvas, x, y, 5.5f * density, item.color, surface);
            String label = elapsed(now - item.start);
            float w = badgeText.measureText(label) + 16 * density;
            float h = 18 * density;
            float cx = Math.max(left + w / 2f, Math.min(right - w / 2f, x));
            float bottomEdge = y - 10 * density;
            rect.set(cx - w / 2f, bottomEdge - h, cx + w / 2f, bottomEdge);
            dot.setStyle(Paint.Style.FILL);
            dot.setColor(item.color);
            canvas.drawRoundRect(rect, h / 2f, h / 2f, dot);
            Paint.FontMetrics metrics = badgeText.getFontMetrics();
            canvas.drawText(label, cx, rect.centerY() - (metrics.ascent + metrics.descent) / 2f, badgeText);
        }
    }

    private void drawSeries(Canvas canvas, LiveState.ChartLine item, long from, long to, int color, float fillAlpha, float lineAlpha,
                            float left, float plotW, float bottom, float plotH, long start, long span, float yMax) {
        path.reset();
        boolean started = false;
        float firstX = 0f;
        float lastX = 0f;
        if (from != Long.MIN_VALUE) {
            firstX = left + plotW * (from - start) / (float) span;
            path.moveTo(firstX, bottom - plotH * item.valueAt(from) / yMax);
            started = true;
            lastX = firstX;
        }
        for (int i = 0; i < item.times.length; i++) {
            long t = item.times[i];
            if (t <= from || t >= to) continue;
            float x = left + plotW * (t - start) / (float) span;
            float y = bottom - plotH * item.values[i] / yMax;
            if (!started) { path.moveTo(x, y); firstX = x; started = true; }
            else path.lineTo(x, y);
            lastX = x;
        }
        if (to != Long.MAX_VALUE) {
            lastX = left + plotW * (to - start) / (float) span;
            path.lineTo(lastX, bottom - plotH * item.valueAt(to) / yMax);
        }
        if (!started) return;
        Path area = new Path(path);
        area.lineTo(lastX, bottom);
        area.lineTo(firstX, bottom);
        area.close();
        fill.setColor(withAlpha(color, Math.round(255 * fillAlpha)));
        canvas.drawPath(area, fill);
        line.setColor(withAlpha(color, Math.round(255 * lineAlpha)));
        canvas.drawPath(path, line);
    }

    private void circle(Canvas canvas, float x, float y, float radius, int fillColor, int strokeColor) {
        dot.setStyle(Paint.Style.FILL);
        dot.setColor(fillColor);
        canvas.drawCircle(x, y, radius, dot);
        dot.setStyle(Paint.Style.STROKE);
        dot.setStrokeWidth(2 * density);
        dot.setColor(strokeColor);
        canvas.drawCircle(x, y, radius, dot);
    }

    /** Same as the chart's label: "45m", "1h 05m". */
    private static String elapsed(long ms) {
        long minutes = Math.max(0, ms / MINUTE);
        long hours = minutes / 60;
        long rest = minutes % 60;
        return hours == 0 ? rest + "m" : hours + "h " + (rest < 10 ? "0" : "") + rest + "m";
    }

    private static int withAlpha(int color, int alpha) {
        return Color.argb(alpha, Color.red(color), Color.green(color), Color.blue(color));
    }
}
