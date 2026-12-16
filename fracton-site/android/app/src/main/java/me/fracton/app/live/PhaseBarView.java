package me.fracton.app.live;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;

/**
 * The phase bar from the app's "Active now" card, drawn natively: one segment
 * per phase (past dimmed, current full, upcoming faint) and a "now" marker.
 */
public class PhaseBarView extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF rect = new RectF();
    private long[] bounds = new long[0];
    private long now;
    private int color = Color.parseColor("#3a9fe8");
    private int markerColor = Color.WHITE;

    public PhaseBarView(Context context) {
        super(context);
    }

    public void set(long[] bounds, long now, int color, int markerColor) {
        this.bounds = bounds;
        this.now = now;
        this.color = color;
        this.markerColor = markerColor;
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        if (bounds.length < 5) return;
        float density = getResources().getDisplayMetrics().density;
        float width = getWidth();
        float barTop = 3 * density;
        float barBottom = getHeight() - 3 * density;
        float gap = 2 * density;
        float radius = 3 * density;
        long total = Math.max(1, bounds[4] - bounds[0]);
        float x = 0;
        for (int i = 0; i < 4; i++) {
            long start = bounds[i];
            long end = bounds[i + 1];
            if (end <= start) continue;
            float segment = width * (end - start) / (float) total;
            int alpha = now >= end ? 140 : now >= start ? 255 : 56;
            paint.setColor(color);
            paint.setAlpha(alpha);
            rect.set(x, barTop, Math.max(x, x + segment - gap), barBottom);
            canvas.drawRoundRect(rect, radius, radius, paint);
            x += segment;
        }
        float marker = width * Math.max(0, Math.min(1, (now - bounds[0]) / (float) total));
        paint.setColor(markerColor);
        paint.setAlpha(255);
        rect.set(marker - density, 0, marker + density, getHeight());
        canvas.drawRoundRect(rect, density, density, paint);
    }
}
