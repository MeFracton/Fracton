package me.fracton.app;

import android.graphics.Color;
import android.webkit.WebView;
import android.os.Build;
import android.content.Intent;
import android.os.Bundle;
import android.os.Looper;
import android.view.Display;
import android.view.View;
import android.view.ViewParent;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

import me.fracton.app.live.LiveActivityPlugin;
import me.fracton.app.live.LiveActivityService;

@SuppressWarnings("deprecation")
public class MainActivity extends BridgeActivity {

    /** Intercepts every committed back action and delegates app routing to JavaScript. */
    private OnBackPressedCallback webViewBackCallback;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LiveActivityPlugin.class);
        super.onCreate(savedInstanceState);
        handleOpenPath(getIntent());

        requestHighestSupportedRefreshRate();

        webViewBackCallback = new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                dispatchBackToJavascript();
            }
        };

        // Registered for the whole activity lifetime, without a LifecycleOwner, to avoid
        // re-register races with the first route.
        getOnBackPressedDispatcher().addCallback(webViewBackCallback);

        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setStatusBarContrastEnforced(false);
            getWindow().setNavigationBarContrastEnforced(false);
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().addJavascriptInterface(new NativeSystemBarsBridge(), "NativeSystemBarsBridge");
            getBridge().getWebView().setBackgroundColor(Color.TRANSPARENT);
            applySystemBarAppearance("#151c25", true);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleOpenPath(intent);
    }

    @Override
    public void onStart() {
        super.onStart();
        // The floating widget only shows while Fracton is in the background.
        LiveActivityService.setAppVisible(true);
    }

    @Override
    public void onStop() {
        LiveActivityService.setAppVisible(false);
        super.onStop();
    }

    /** A tap on the "Active now" notification or widget opens the page it was about. */
    private void handleOpenPath(Intent intent) {
        if (intent == null) return;
        String path = intent.getStringExtra(LiveActivityService.EXTRA_PATH);
        if (path == null) return;
        intent.removeExtra(LiveActivityService.EXTRA_PATH);
        LiveActivityPlugin.open(path);
    }

    /**
     * JavaScript gets the first say on every back press: a sheet can be open even when
     * WebView.canGoBack() is false. It returns false only when nothing in the app can
     * handle it, and then Android takes over.
     */
    private void dispatchBackToJavascript() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            dispatchBackToAndroid();
            return;
        }

        WebView webView = getBridge().getWebView();
        webView.evaluateJavascript(
                "Boolean(window.__nativeBackCommit&&window.__nativeBackCommit())",
                handled -> {
                    if ("true".equals(handled)) return;
                    dispatchBackToAndroid();
                }
        );
    }

    private void dispatchBackToAndroid() {
        webViewBackCallback.setEnabled(false);
        try {
            getOnBackPressedDispatcher().onBackPressed();
        } finally {
            if (!isFinishing() && (Build.VERSION.SDK_INT < Build.VERSION_CODES.JELLY_BEAN_MR1 || !isDestroyed())) {
                webViewBackCallback.setEnabled(true);
            }
        }
    }

    /**
     * Let high-refresh Android displays present WebView frames above 60 Hz.
     * Android can still select a lower rate for battery, thermal, or system
     * policy reasons, so this is a preference rather than a guarantee.
     */
    private void requestHighestSupportedRefreshRate() {
        try {
            Display display = getWindowManager().getDefaultDisplay();
            float highestRefreshRate = 0f;
            for (Display.Mode mode : display.getSupportedModes()) {
                highestRefreshRate = Math.max(highestRefreshRate, mode.getRefreshRate());
            }

            if (highestRefreshRate <= 0f) return;

            WindowManager.LayoutParams attributes = getWindow().getAttributes();
            attributes.preferredRefreshRate = highestRefreshRate;
            getWindow().setAttributes(attributes);
        } catch (Throwable ignored) {
            // Refresh-rate hints must never prevent the app from starting.
        }
    }

    private void applySystemBarAppearance(String colorHex, boolean darkTheme) {
        int color;
        try {
            color = Color.parseColor(colorHex);
        } catch (IllegalArgumentException exception) {
            color = Color.parseColor("#151c25");
        }

        View decorView = getWindow().getDecorView();
        decorView.setBackgroundColor(color);

        View contentRoot = findViewById(android.R.id.content);
        if (contentRoot != null) {
            contentRoot.setBackgroundColor(color);
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            ViewParent parent = getBridge().getWebView().getParent();
            if (parent instanceof View) {
                ((View) parent).setBackgroundColor(color);
            }
        }

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), decorView);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(!darkTheme);
            controller.setAppearanceLightNavigationBars(!darkTheme);
        }

        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
    }

    private final class NativeSystemBarsBridge {
        @JavascriptInterface
        public void setColors(String colorHex, boolean darkTheme) {
            runOnUiThread(() -> applySystemBarAppearance(colorHex, darkTheme));
        }

        /** Kept for existing page code; JavaScript decides whether back was handled. */
        @JavascriptInterface
        public void setBackEnabled(boolean ignoredEnabledState) {
            runOnUiThread(() -> {
                if (webViewBackCallback != null) {
                    webViewBackCallback.setEnabled(true);
                }
            });
        }

        /**
         * Whether the WebView has back history. JavaScript uses this as one signal among others.
         * canGoBack() is UI-thread only, so it runs via runOnUiThread() with a short timeout;
         * on timeout or error it returns false.
         */
        @JavascriptInterface
        public boolean getCanGoBack() {
            try {
                if (Looper.myLooper() == Looper.getMainLooper()) {
                    return getCanGoBackUnsafe();
                }
                final boolean[] result = new boolean[]{false};
                final CountDownLatch latch = new CountDownLatch(1);
                runOnUiThread(() -> {
                    try {
                        result[0] = getCanGoBackUnsafe();
                    } catch (Throwable ignored) {
                    } finally {
                        latch.countDown();
                    }
                });
                if (!latch.await(100, TimeUnit.MILLISECONDS)) {
                    return false;
                }
                return result[0];
            } catch (Throwable ignored) {
                return false;
            }
        }

        private boolean getCanGoBackUnsafe() {
            if (getBridge() == null) return false;
            WebView wv = getBridge().getWebView();
            return wv != null && wv.canGoBack();
        }
    }
}
