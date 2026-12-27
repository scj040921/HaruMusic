package com.haruapps.harumusic;

import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.util.Log;
import android.view.Display;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;

import androidx.appcompat.app.AlertDialog;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

import java.util.Locale;

public class MainActivity extends BridgeActivity {
    private Insets safeArea = Insets.NONE;
    private boolean recoveringRenderer;
    private boolean highRefreshRequested;
    private final Runnable releaseRefresh = () -> setInteractionRate(0);

    // Ask for a higher refresh rate only during input and its settling animation.
    // Never switch resolution or hold a high refresh rate for idle playback.
    void beginInteraction() {
        View decor = getWindow().getDecorView();
        decor.removeCallbacks(releaseRefresh);
        if (!highRefreshRequested && hasWindowFocus()
                && !getSystemService(PowerManager.class).isPowerSaveMode()) {
            Display display = decor.getDisplay();
            if (display != null) {
                Display.Mode current = display.getMode();
                float rate = 60;
                for (Display.Mode mode : display.getSupportedModes()) {
                    if (mode.getPhysicalWidth() != current.getPhysicalWidth()
                            || mode.getPhysicalHeight() != current.getPhysicalHeight()) continue;
                    float hz = mode.getRefreshRate();
                    if (hz > rate && hz <= 121) rate = hz;
                }
                if (rate > 61) setInteractionRate(Math.max(rate, current.getRefreshRate()));
            }
        }
        if (highRefreshRequested) decor.postDelayed(releaseRefresh, 2000);
    }

    private void setInteractionRate(float rate) {
        highRefreshRequested = rate > 0;
        if (Build.VERSION.SDK_INT >= 35 && getBridge() != null) {
            getBridge().getWebView().setRequestedFrameRate(
                    rate > 0 ? rate : View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT);
        } else {
            WindowManager.LayoutParams attributes = getWindow().getAttributes();
            attributes.preferredRefreshRate = rate;
            getWindow().setAttributes(attributes);
        }
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent event) {
        int action = event.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN) {
            beginInteraction();
            // A touch sequence ends with UP/CANCEL, even for long drags.
            if (highRefreshRequested) getWindow().getDecorView().removeCallbacks(releaseRefresh);
        }
        if (highRefreshRequested && (action == MotionEvent.ACTION_UP
                || action == MotionEvent.ACTION_CANCEL)) {
            View decor = getWindow().getDecorView();
            decor.removeCallbacks(releaseRefresh);
            decor.postDelayed(releaseRefresh, 1100);
        }
        return super.dispatchTouchEvent(event);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (!hasFocus) resetRefresh();
    }

    @Override
    public void onPause() {
        resetRefresh();
        super.onPause();
    }

    private void resetRefresh() {
        getWindow().getDecorView().removeCallbacks(releaseRefresh);
        if (highRefreshRequested) setInteractionRate(0);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HaruMediaPlugin.class);
        registerPlugin(HaruBackPlugin.class);
        registerPlugin(HaruLocalMusicPlugin.class);
        registerPlugin(HaruDownloadPlugin.class);
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) {
            getWindow().setNavigationBarContrastEnforced(false);
            getWindow().setStatusBarContrastEnforced(false);
        }

        if (getBridge() == null) return;
        // Hide the WebView overlay without affecting gestures or horizontal scroll.
        getBridge().getWebView().setVerticalScrollBarEnabled(false);
        getBridge().addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView webView) {
                // A navigation creates a new document even if the insets never changed.
                publishSafeArea(webView);
            }

            @Override
            public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    Log.e("HaruMusicWebView", detail.didCrash()
                            ? "WebView renderer crashed" : "WebView renderer was terminated");
                }
                return recoverRenderer(webView);
            }
        });

        View decor = getWindow().getDecorView();
        ViewCompat.setOnApplyWindowInsetsListener(decor, (view, insets) -> {
            Insets next = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout());
            if (!next.equals(safeArea)) {
                safeArea = next;
                if (getBridge() != null) publishSafeArea(getBridge().getWebView());
            }
            return insets;
        });
        ViewCompat.requestApplyInsets(decor);
    }

    private void publishSafeArea(WebView webView) {
        if (webView == null) return;
        webView.post(() -> {
            if (recoveringRenderer || getBridge() == null || webView != getBridge().getWebView()) return;
            float density = getResources().getDisplayMetrics().density;
            String script = String.format(Locale.US,
                    "(function(){var s=document.documentElement.style;"
                    + "s.setProperty('--safe-area-inset-top','%fpx');"
                    + "s.setProperty('--safe-area-inset-right','%fpx');"
                    + "s.setProperty('--safe-area-inset-bottom','%fpx');"
                    + "s.setProperty('--safe-area-inset-left','%fpx');})();",
                    safeArea.top / density, safeArea.right / density,
                    safeArea.bottom / density, safeArea.left / density);
            webView.evaluateJavascript(script, null);
        });
    }

    private boolean recoverRenderer(WebView failedView) {
        if (recoveringRenderer) return true;
        Bridge failedBridge = getBridge();
        if (failedBridge == null || failedView != failedBridge.getWebView()) return false;
        recoveringRenderer = true;
        if (failedView.getParent() instanceof ViewGroup) {
            ((ViewGroup) failedView.getParent()).removeView(failedView);
        }
        // Leave the failed document detached. Restarting the activity creates a
        // fresh WebView without automatically repeating the failed operation.
        bridge = null;
        stopService(new Intent(this, HaruMediaService.class));
        try {
            failedBridge.onDestroy();
        } catch (RuntimeException error) {
            Log.w("HaruMusicWebView", "Unable to close the old bridge", error);
        } finally {
            failedView.destroy();
        }
        if (!isFinishing() && !isDestroyed()) {
            new AlertDialog.Builder(this)
                    .setTitle(R.string.renderer_recovery_title)
                    .setMessage(R.string.renderer_recovery_message)
                    .setCancelable(false)
                    .setNegativeButton(R.string.renderer_recovery_close, (dialog, which) -> finish())
                    .setPositiveButton(R.string.renderer_recovery_retry, (dialog, which) -> recreate())
                    .show();
        }
        return true;
    }
}
