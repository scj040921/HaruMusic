package com.haruapps.harumusic;

import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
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
