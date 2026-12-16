package me.fracton.app.live;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.View;

/**
 * The small effect curve from the app's compact views (active-now.ts
 * miniCurve): rises through the come-up, holds the peak, falls off, with a
 * line at "now".
 */
public class PhaseCurveView extends View {
    private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint marker = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private long[] bounds = new long[0];
    private long now;

    public PhaseCurveView(Context context) {
        super(context);
        float density = context.getResources().getDisplayMetrics().density;
        line.setStyle(Paint.Style.STROKE);
        line.setStrokeWidth(1.6f * density);
        line.setStrokeCap(Paint.Cap.ROUND);
        marker.setStrokeWidth(1.4f * density);
        marker.setStrokeCap(Paint.Cap.ROUND);
        fill.setStyle(Paint.Style.FILL);
    }

    public void set(long[] bounds, long now, int color, int markerColor) {
        this.bounds = bounds;
        this.now = now;
        line.setColor(color);
        fill.setColor(Color.argb(62, Color.red(color), Color.green(color), Color.blue(color)));
        marker.setColor(markerColor);
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        if (bounds.length < 5) return;
        float width = getWidth();
        float height = getHeight();
        float pad = line.getStrokeWidth();
        long span = Math.max(1, bounds[4] - bounds[0]);
        float[] levels = {0f, 0.12f, 1f, 0.92f, 0f};
        float[] xs = new float[5];
        float[] ys = new float[5];
        for (int i = 0; i < 5; i++) {
            xs[i] = pad + (width - 2 * pad) * (bounds[i] - bounds[0]) / (float) span;
            ys[i] = height - pad - levels[i] * (height - 2 * pad);
        }
        path.reset();
        path.moveTo(xs[0], ys[0]);
        for (int i = 1; i < 5; i++) {
            float mid = (xs[i - 1] + xs[i]) / 2f;
            path.cubicTo(mid, ys[i - 1], mid, ys[i], xs[i], ys[i]);
        }
        Path area = new Path(path);
        area.lineTo(xs[4], height);
        area.lineTo(xs[0], height);
        area.close();
        canvas.drawPath(area, fill);
        canvas.drawPath(path, line);
        float x = pad + (width - 2 * pad) * Math.max(0, Math.min(1, (now - bounds[0]) / (float) span));
        canvas.drawLine(x, 0, x, height, marker);
    }
}
