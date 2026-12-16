package me.fracton.app.live;

import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.animation.DecelerateInterpolator;
import android.os.Build;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.List;

/**
 * The floating widget shown over other apps while something is active and
 * Fracton is in the background. Collapsed it is a small pill (phase and time
 * left); tap it for a card with every active substance, its phase bar, and a
 * way back into the app. Drag it to either edge; the position is remembered.
 * While dragging, an ✕ rises at the bottom of the screen: drop the widget on
 * it to hide it until the next time you leave Fracton.
 */
final class LiveWidget {
    interface Listener {
        void onOpen(String href);

        void onDismiss();
    }

    private static final String PREFS = "fracton_live_widget";

    private final Context context;
    private final Listener listener;
    private final WindowManager windowManager;
    private final SharedPreferences prefs;
    private final float density;

    private FrameLayout root;
    private WindowManager.LayoutParams params;
    /** The ✕ drop target shown at the bottom while dragging. */
    private FrameLayout dismissRoot;
    private TextView dismissTarget;
    private boolean overDismiss;
    /** Screen y minus window y (the status bar), measured when a drag starts. */
    private int dragOffsetY;
    /** Where the pill sat before the card opened in the middle of the screen. */
    private int pillX;
    private int pillY;
    private int pillWidth;
    private int pillHeight;
    private boolean expanded;
    private boolean animating;
    private LiveState state;
    private List<LiveState.Item> active;
    private long now;

    // Palette, matching the app's themes.
    private int surface;
    private int line;
    private int text;
    private int muted;

    LiveWidget(Context context, Listener listener) {
        this.context = context;
        this.listener = listener;
        this.windowManager = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
        this.prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        this.density = context.getResources().getDisplayMetrics().density;
    }

    void show(LiveState state, List<LiveState.Item> active, long now) {
        this.state = state;
        this.active = active;
        this.now = now;
        applyTheme(state.theme);
        if (root == null) attach();
        // A tick mid-animation would swap the card out from under it; the next tick catches up.
        if (!animating) render();
    }

    void hide() {
        if (cardAnimator != null) cardAnimator.cancel();
        removeDismissTarget();
        if (root == null) return;
        try {
            windowManager.removeView(root);
        } catch (Exception ignored) {
        }
        root = null;
        expanded = false;
        animating = false;
    }

    // ------------------------------------------------------------ Window

    @SuppressLint("ClickableViewAccessibility")
    private void attach() {
        root = new FrameLayout(context);
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
        params = new WindowManager.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
                PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.START;
        DisplayMetrics metrics = context.getResources().getDisplayMetrics();
        params.y = prefs.getInt("y", (int) (metrics.heightPixels * 0.28f));
        params.x = 0;
        root.setOnTouchListener((view, event) -> {
            if (event.getAction() == MotionEvent.ACTION_OUTSIDE && expanded) {
                collapse();
                return true;
            }
            return false;
        });
        try {
            windowManager.addView(root, params);
        } catch (Exception exception) {
            root = null;
        }
    }

    private boolean onRight() {
        return prefs.getBoolean("right", true);
    }

    /** Pins the widget to its edge once its size is known. */
    private void snapToEdge(boolean animate) {
        if (root == null) return;
        root.post(() -> {
            if (root == null) return;
            DisplayMetrics metrics = context.getResources().getDisplayMetrics();
            int margin = dp(8);
            int target = onRight() ? metrics.widthPixels - root.getWidth() - margin : margin;
            int maxY = Math.max(margin, metrics.heightPixels - root.getHeight() - dp(48));
            params.y = Math.max(dp(24), Math.min(params.y, maxY));
            if (!animate) {
                params.x = target;
                update();
                return;
            }
            ValueAnimator animator = ValueAnimator.ofInt(params.x, target);
            animator.setDuration(180);
            animator.addUpdateListener(animation -> {
                params.x = (int) animation.getAnimatedValue();
                update();
            });
            animator.start();
        });
    }

    private void update() {
        if (root == null) return;
        try {
            windowManager.updateViewLayout(root, params);
        } catch (Exception ignored) {
        }
    }

    // ------------------------------------------------------------ Content

    private void render() {
        if (root == null || active == null || active.isEmpty()) return;
        root.removeAllViews();
        if (expanded) {
            useCardWindow();
            View card = buildCard();
            FrameLayout.LayoutParams cardParams = new FrameLayout.LayoutParams(dp(276), ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
            cardParams.bottomMargin = dp(48);
            root.addView(card, cardParams);
        } else {
            usePillWindow();
            root.addView(buildPill());
            snapToEdge(false);
        }
    }

    /** The open card lives in a see-through full-screen layer, so it can glide to the middle without the window jumping. */
    private void useCardWindow() {
        if (params.width == ViewGroup.LayoutParams.MATCH_PARENT) return;
        params.width = ViewGroup.LayoutParams.MATCH_PARENT;
        params.height = ViewGroup.LayoutParams.MATCH_PARENT;
        params.x = 0;
        params.y = 0;
        root.setOnClickListener(view -> collapse());
        update();
    }

    private void usePillWindow() {
        if (root == null) return;
        root.setBackgroundColor(Color.TRANSPARENT);
        root.setOnClickListener(null);
        root.setClickable(false);
        if (params.width == ViewGroup.LayoutParams.WRAP_CONTENT) return;
        params.width = ViewGroup.LayoutParams.WRAP_CONTENT;
        params.height = ViewGroup.LayoutParams.WRAP_CONTENT;
        params.x = pillX;
        params.y = pillY;
        update();
    }

    private static final int SCRIM_ALPHA = 0x59;
    private static final android.view.animation.Interpolator EASE =
            new android.view.animation.PathInterpolator(0.2f, 0f, 0f, 1f);

    private void setScrim(float fraction) {
        if (root != null) root.setBackgroundColor(Color.argb((int) (SCRIM_ALPHA * fraction), 0, 0, 0));
    }

    private float pillScreenCx;
    private float pillScreenCy;
    private ValueAnimator cardAnimator;

    /** The card's resting centre on screen, from its layout (not its current transform). */
    private float[] cardCentre(View card) {
        int[] at = new int[2];
        root.getLocationOnScreen(at);
        return new float[] { at[0] + card.getLeft() + card.getWidth() / 2f, at[1] + card.getTop() + card.getHeight() / 2f };
    }

    /** Places the card between the pill (0) and its resting spot (1). */
    private void morph(View card, float[] centre, float progress, float alpha) {
        float sx = card.getWidth() == 0 ? 0.3f : Math.min(1f, pillWidth / (float) card.getWidth());
        float sy = card.getHeight() == 0 ? 0.3f : Math.min(1f, pillHeight / (float) card.getHeight());
        float rest = 1f - progress;
        card.setTranslationX((pillScreenCx - centre[0]) * rest);
        card.setTranslationY((pillScreenCy - centre[1]) * rest);
        card.setScaleX(sx + (1f - sx) * progress);
        card.setScaleY(sy + (1f - sy) * progress);
        card.setAlpha(alpha);
        setScrim(progress);
    }

    /** Opens the card: it grows out of the pill into the middle of the screen. */
    private void expand() {
        if (root == null || animating) return;
        int[] at = new int[2];
        root.getLocationOnScreen(at);
        pillX = params.x;
        pillY = params.y;
        pillWidth = root.getWidth();
        pillHeight = root.getHeight();
        pillScreenCx = at[0] + pillWidth / 2f;
        pillScreenCy = at[1] + pillHeight / 2f;
        expanded = true;
        animating = true;
        render();
        View card = root == null ? null : root.getChildAt(0);
        if (card == null) { animating = false; return; }
        card.setAlpha(0f);
        int screenWidth = context.getResources().getDisplayMetrics().widthPixels;
        int[] waited = {0};
        // The window grows to full screen asynchronously. Skip frames until it has, so the
        // card never shows in the wrong place; the pill stays on screen meanwhile.
        card.getViewTreeObserver().addOnPreDrawListener(new android.view.ViewTreeObserver.OnPreDrawListener() {
            @Override
            public boolean onPreDraw() {
                if (root == null) return true;
                if (root.getWidth() < screenWidth * 0.9f && waited[0]++ < 12) return false;
                card.getViewTreeObserver().removeOnPreDrawListener(this);
                float[] centre = cardCentre(card);
                morph(card, centre, 0f, 0f);
                cardAnimator = ValueAnimator.ofFloat(0f, 1f);
                cardAnimator.setDuration(340);
                cardAnimator.setInterpolator(EASE);
                cardAnimator.addUpdateListener(animation -> {
                    float f = (float) animation.getAnimatedValue();
                    float time = animation.getAnimatedFraction();
                    morph(card, centre, f, Math.min(1f, time / 0.35f));
                });
                cardAnimator.addListener(new android.animation.AnimatorListenerAdapter() {
                    @Override
                    public void onAnimationEnd(android.animation.Animator animation) {
                        animating = false;
                        morph(card, centre, 1f, 1f);
                    }
                });
                cardAnimator.start();
                return true;
            }
        });
    }

    /** Closes the card: it shrinks back into the pill's spot, then the pill takes over. */
    private void collapse() {
        if (animating) return;
        View card = root == null ? null : root.getChildAt(0);
        if (!expanded || card == null || card.getWidth() == 0) {
            expanded = false;
            render();
            return;
        }
        animating = true;
        float[] centre = cardCentre(card);
        cardAnimator = ValueAnimator.ofFloat(1f, 0f);
        cardAnimator.setDuration(280);
        cardAnimator.setInterpolator(EASE);
        cardAnimator.addUpdateListener(animation -> {
            float f = (float) animation.getAnimatedValue();
            float time = animation.getAnimatedFraction();
            morph(card, centre, f, time < 0.6f ? 1f : 1f - (time - 0.6f) / 0.4f);
        });
        cardAnimator.addListener(new android.animation.AnimatorListenerAdapter() {
            @Override
            public void onAnimationEnd(android.animation.Animator animation) {
                animating = false;
                expanded = false;
                render();
                View pill = root == null ? null : root.getChildAt(0);
                if (pill == null) return;
                float alpha = pill.getAlpha();
                pill.setAlpha(0f);
                pill.animate().alpha(alpha).setDuration(120).start();
            }
        });
        cardAnimator.start();
    }

    // ------------------------------------------------------------ Drop to hide

    private void showDismissTarget() {
        if (dismissRoot != null) return;
        dismissRoot = new FrameLayout(context);
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
                PixelFormat.TRANSLUCENT);
        lp.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        lp.y = dp(56);
        dismissTarget = label("✕", 22, Color.WHITE, true);
        dismissTarget.setGravity(Gravity.CENTER);
        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(Color.argb(200, 20, 24, 30));
        circle.setStroke(dp(2), Color.argb(140, 255, 255, 255));
        dismissTarget.setBackground(circle);
        dismissTarget.setElevation(dp(8));
        dismissTarget.setContentDescription("Drop here to hide the widget");
        FrameLayout.LayoutParams targetParams = new FrameLayout.LayoutParams(dp(60), dp(60));
        targetParams.setMargins(dp(14), dp(14), dp(14), dp(14));
        dismissRoot.addView(dismissTarget, targetParams);
        try {
            windowManager.addView(dismissRoot, lp);
        } catch (Exception exception) {
            dismissRoot = null;
            dismissTarget = null;
            return;
        }
        dismissTarget.setAlpha(0f);
        dismissTarget.setTranslationY(dp(40));
        dismissTarget.animate().alpha(1f).translationY(0f).setDuration(200)
                .setInterpolator(new DecelerateInterpolator()).start();
    }

    private void removeDismissTarget() {
        if (dismissRoot == null) return;
        FrameLayout gone = dismissRoot;
        TextView target = dismissTarget;
        dismissRoot = null;
        dismissTarget = null;
        overDismiss = false;
        Runnable remove = () -> {
            try {
                windowManager.removeView(gone);
            } catch (Exception ignored) {
            }
        };
        if (target == null) {
            remove.run();
            return;
        }
        target.animate().alpha(0f).translationY(dp(40)).setDuration(160).withEndAction(remove).start();
    }

    /** The ✕'s centre on screen, or null before it is laid out. */
    private int[] dismissCenter() {
        if (dismissTarget == null || dismissTarget.getWidth() == 0) return null;
        int[] at = new int[2];
        dismissTarget.getLocationOnScreen(at);
        return new int[] { at[0] + dismissTarget.getWidth() / 2, at[1] + dismissTarget.getHeight() / 2 };
    }

    /**
     * Moves the widget for one drag step: under the finger, or pulled onto
     * the ✕ while the finger is close to it. One window update per step, so
     * it never flickers between the two places.
     */
    private void dragTo(View pill, int fingerX, int fingerY, int freeX, int freeY) {
        int[] center = dismissCenter();
        double distance = center == null ? Double.MAX_VALUE : Math.hypot(fingerX - center[0], fingerY - center[1]);
        // Pull in at 90 dp, let go only past 130 dp, so the edge doesn't flutter.
        boolean near = overDismiss ? distance < dp(130) : distance < dp(90);
        if (near != overDismiss) {
            overDismiss = near;
            if (dismissTarget != null) {
                dismissTarget.animate().scaleX(near ? 1.25f : 1f).scaleY(near ? 1.25f : 1f).setDuration(140).start();
            }
            if (near) pill.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
        }
        if (near && root != null) {
            params.x = center[0] - root.getWidth() / 2;
            params.y = center[1] - root.getHeight() / 2 - dragOffsetY;
        } else {
            params.x = freeX;
            params.y = freeY;
        }
        update();
    }

    /** Dropped on the ✕: shrink into it, then hide until the next time. */
    private void dropOnDismiss(View pill) {
        pill.animate().scaleX(0.2f).scaleY(0.2f).alpha(0f).setDuration(180)
                .withEndAction(() -> {
                    removeDismissTarget();
                    listener.onDismiss();
                })
                .start();
    }

    @SuppressLint("ClickableViewAccessibility")
    private View buildPill() {
        LiveState.Item main = state.lead(active);
        float scale = "small".equals(state.widgetSize) ? 0.85f : "large".equals(state.widgetSize) ? 1.2f : 1f;
        LinearLayout pill = new LinearLayout(context);
        pill.setOrientation(LinearLayout.HORIZONTAL);
        pill.setGravity(Gravity.CENTER_VERTICAL);
        pill.setPadding(dp(12 * scale), dp(8 * scale), dp(12 * scale), dp(8 * scale));
        pill.setBackground(rounded(surface, line, dp(999)));
        pill.setElevation(dp(6));
        pill.setAlpha(Math.max(0.4f, Math.min(1f, state.widgetOpacity / 100f)));
        String summary = main.describe(now, state.widgetFields);
        pill.setContentDescription("Active now: " + main.name + ", " + main.phaseAt(now) + ", " + main.nextAt(now)
                + ". " + ("open".equals(state.widgetTap) ? "Tap to open Fracton." : "Tap for details."));

        if ("graph".equals(state.widgetVisual)) {
            PhaseCurveView curve = new PhaseCurveView(context);
            curve.set(main.bounds, now, main.color, text);
            pill.addView(curve, new LinearLayout.LayoutParams(dp(44 * scale), dp(18 * scale)));
        } else if ("bar".equals(state.widgetVisual)) {
            PhaseBarView bar = new PhaseBarView(context);
            bar.set(main.bounds, now, main.color, text);
            pill.addView(bar, new LinearLayout.LayoutParams(dp(44 * scale), dp(12 * scale)));
        } else {
            pill.addView(dot(main.color), new LinearLayout.LayoutParams(dp(8 * scale), dp(8 * scale)));
        }
        if (!summary.isEmpty()) {
            TextView label = label(summary, Math.round(13 * scale), text, true);
            label.setSingleLine(true);
            label.setEllipsize(TextUtils.TruncateAt.END);
            label.setMaxWidth(dp(220 * scale));
            LinearLayout.LayoutParams labelParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            labelParams.leftMargin = dp(8 * scale);
            pill.addView(label, labelParams);
        }
        if (state.widgetExtra && active.size() > 1) {
            TextView extra = label("+" + (active.size() - 1), Math.round(11 * scale), muted, true);
            extra.setPadding(dp(6), dp(1), dp(6), dp(1));
            extra.setBackground(rounded(withAlpha(text, 20), Color.TRANSPARENT, dp(999)));
            LinearLayout.LayoutParams extraParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            extraParams.leftMargin = dp(6);
            pill.addView(extra, extraParams);
        }

        int slop = ViewConfiguration.get(context).getScaledTouchSlop();
        float[] start = new float[4];
        boolean[] dragging = {false};
        pill.setOnTouchListener((view, event) -> {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    start[0] = event.getRawX();
                    start[1] = event.getRawY();
                    start[2] = params.x;
                    start[3] = params.y;
                    dragging[0] = false;
                    if (root != null) {
                        int[] rootAt = new int[2];
                        root.getLocationOnScreen(rootAt);
                        dragOffsetY = rootAt[1] - params.y;
                    }
                    view.animate().scaleX(0.94f).scaleY(0.94f).setDuration(90).start();
                    return true;
                case MotionEvent.ACTION_MOVE:
                    float dx = event.getRawX() - start[0];
                    float dy = event.getRawY() - start[1];
                    if (!dragging[0] && Math.hypot(dx, dy) > slop) {
                        dragging[0] = true;
                        view.animate().scaleX(1f).scaleY(1f).setDuration(120).start();
                        showDismissTarget();
                    }
                    if (dragging[0]) {
                        dragTo(view, (int) event.getRawX(), (int) event.getRawY(), (int) (start[2] + dx), (int) (start[3] + dy));
                    }
                    return true;
                case MotionEvent.ACTION_UP:
                    if (!dragging[0]) {
                        view.animate().scaleX(1f).scaleY(1f).setDuration(120).start();
                        if ("open".equals(state.widgetTap)) {
                            listener.onOpen(LiveState.hrefFor(active));
                        } else {
                            expand();
                        }
                    } else if (overDismiss) {
                        dropOnDismiss(view);
                    } else {
                        removeDismissTarget();
                        DisplayMetrics metrics = context.getResources().getDisplayMetrics();
                        boolean right = params.x + view.getWidth() / 2f > metrics.widthPixels / 2f;
                        prefs.edit().putBoolean("right", right).putInt("y", params.y).apply();
                        snapToEdge(true);
                    }
                    return true;
                case MotionEvent.ACTION_CANCEL:
                    view.animate().scaleX(1f).scaleY(1f).setDuration(120).start();
                    removeDismissTarget();
                    snapToEdge(true);
                    return true;
                default:
                    return false;
            }
        });
        return pill;
    }

    private View buildCard() {
        LinearLayout card = new LinearLayout(context);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(14), dp(12), dp(14), dp(14));
        card.setBackground(rounded(surface, line, dp(16)));
        card.setElevation(dp(10));
        card.setLayoutParams(new FrameLayout.LayoutParams(dp(276), ViewGroup.LayoutParams.WRAP_CONTENT));

        LinearLayout header = new LinearLayout(context);
        header.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = label("ACTIVE NOW", 11, muted, true);
        title.setLetterSpacing(0.1f);
        header.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView collapse = label("✕", 14, muted, false);
        collapse.setGravity(Gravity.CENTER);
        collapse.setContentDescription("Make smaller");
        collapse.setOnClickListener(view -> collapse());
        header.addView(collapse, new LinearLayout.LayoutParams(dp(32), dp(32)));
        card.addView(header);

        boolean graph = "graph".equals(state.widgetPanel);
        List<String> hrefs = new java.util.ArrayList<>();
        for (LiveState.Item item : active) if (!hrefs.contains(item.href)) hrefs.add(item.href);
        for (String href : hrefs) {
            List<LiveState.ChartLine> chart = graph ? state.charts.get(href) : null;
            boolean hasChart = chart != null && !chart.isEmpty();
            for (LiveState.Item item : active) {
                if (!item.href.equals(href)) continue;
                card.addView(buildRow(item, !hasChart));
            }
            if (hasChart) {
                // The same chart the app's Active now list shows for this experience.
                ExperienceChartView view = new ExperienceChartView(context);
                view.set(chart, now, surface, line, text, muted);
                LinearLayout.LayoutParams chartParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(132));
                chartParams.topMargin = dp(2);
                card.addView(view, chartParams);
            }
        }

        LinearLayout actions = new LinearLayout(context);
        actions.setPadding(0, dp(10), 0, 0);
        TextView open = button("Open Fracton", true);
        open.setOnClickListener(view -> {
            expanded = false;
            usePillWindow();
            listener.onOpen(LiveState.hrefFor(active));
        });
        // Hiding is done by dragging the widget onto the ✕, so Open gets the full row.
        actions.addView(open, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(40)));
        card.addView(actions);
        card.setClickable(true);
        return card;
    }

    private View buildRow(LiveState.Item item, boolean withPicture) {
        LinearLayout row = new LinearLayout(context);
        row.setOrientation(LinearLayout.VERTICAL);
        row.setPadding(0, dp(6), 0, dp(6));

        LinearLayout head = new LinearLayout(context);
        head.setGravity(Gravity.CENTER_VERTICAL);
        head.addView(dot(item.color), new LinearLayout.LayoutParams(dp(8), dp(8)));
        TextView name = label(item.name, 14, text, true);
        name.setSingleLine(true);
        name.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams nameParams = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        nameParams.leftMargin = dp(8);
        head.addView(name, nameParams);
        if (!item.dose.isEmpty()) head.addView(label(item.dose, 12, muted, false));
        row.addView(head);

        String next = item.nextAt(now);
        TextView meta = label(item.phaseAt(now) + (next.isEmpty() ? "" : " · " + next)
                + " · ends around " + LiveState.clock(item.endsAt()), 12, muted, false);
        meta.setPadding(dp(16), dp(2), 0, withPicture ? dp(4) : 0);
        row.addView(meta);
        if (!withPicture) return row;

        View picture;
        int pictureHeight;
        if ("graph".equals(state.widgetPanel)) {
            PhaseCurveView curve = new PhaseCurveView(context);
            curve.set(item.bounds, now, item.color, text);
            picture = curve;
            pictureHeight = dp(34);
        } else {
            PhaseBarView bar = new PhaseBarView(context);
            bar.set(item.bounds, now, item.color, text);
            picture = bar;
            pictureHeight = dp(11);
        }
        LinearLayout.LayoutParams pictureParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, pictureHeight);
        pictureParams.leftMargin = dp(16);
        row.addView(picture, pictureParams);
        return row;
    }

    // ------------------------------------------------------------ Helpers

    private void applyTheme(String theme) {
        if ("light".equals(theme)) {
            surface = Color.parseColor("#FFFFFF");
            line = Color.parseColor("#D9DDE3");
            text = Color.parseColor("#11161C");
            muted = Color.parseColor("#5B6470");
        } else if ("black".equals(theme)) {
            surface = Color.parseColor("#000000");
            line = Color.parseColor("#262C35");
            text = Color.parseColor("#EEF0F2");
            muted = Color.parseColor("#9AA0A8");
        } else {
            surface = Color.parseColor("#151C25");
            line = Color.parseColor("#2B313B");
            text = Color.parseColor("#EEF0F2");
            muted = Color.parseColor("#9AA0A8");
        }
    }

    private TextView label(String value, int sp, int color, boolean bold) {
        TextView view = new TextView(context);
        view.setText(value);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        view.setTextColor(color);
        view.setTypeface(Typeface.create("sans-serif-medium", bold ? Typeface.BOLD : Typeface.NORMAL));
        view.setIncludeFontPadding(false);
        return view;
    }

    private TextView button(String value, boolean primary) {
        int accent = state.accent;
        TextView view = label(value, 14, primary ? readableOn(accent) : text, true);
        view.setGravity(Gravity.CENTER);
        view.setPadding(dp(14), 0, dp(14), 0);
        view.setBackground(primary ? rounded(accent, accent, dp(10)) : rounded(Color.TRANSPARENT, line, dp(10)));
        view.setClickable(true);
        view.setFocusable(true);
        return view;
    }

    private View dot(int color) {
        View dot = new View(context);
        GradientDrawable shape = new GradientDrawable();
        shape.setShape(GradientDrawable.OVAL);
        shape.setColor(color);
        dot.setBackground(shape);
        return dot;
    }

    private GradientDrawable rounded(int fill, int stroke, int radius) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(fill);
        shape.setCornerRadius(radius);
        if (stroke != Color.TRANSPARENT) shape.setStroke(Math.max(1, dp(1)), stroke);
        return shape;
    }

    private static int withAlpha(int color, int alpha) {
        return Color.argb(alpha, Color.red(color), Color.green(color), Color.blue(color));
    }

    private static int readableOn(int color) {
        double luminance = (0.299 * Color.red(color) + 0.587 * Color.green(color) + 0.114 * Color.blue(color)) / 255;
        return luminance > 0.55 ? Color.parseColor("#071019") : Color.WHITE;
    }

    private int dp(float value) {
        return Math.round(value * density);
    }
}
