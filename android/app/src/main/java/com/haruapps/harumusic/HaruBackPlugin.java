package com.haruapps.harumusic;

import androidx.activity.BackEventCompat;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "HaruBack")
public class HaruBackPlugin extends Plugin {
    private boolean disposed;

    private void send(String phase, BackEventCompat event) {
        if (disposed) return;
        if (("start".equals(phase) || "commit".equals(phase)) && getActivity() instanceof MainActivity) {
            ((MainActivity) getActivity()).beginInteraction();
        }
        JSObject data = new JSObject();
        data.put("phase", phase);
        if (event != null) {
            data.put("progress", event.getProgress());
            data.put("edge", event.getSwipeEdge());
        }
        getBridge().triggerWindowJSEvent("haru-back", data.toString());
    }

    private final OnBackPressedCallback callback = new OnBackPressedCallback(false) {
        @Override public void handleOnBackStarted(BackEventCompat event) { send("start", event); }
        @Override public void handleOnBackProgressed(BackEventCompat event) { send("progress", event); }
        @Override public void handleOnBackCancelled() { send("cancel", null); }
        // Also covers three-button navigation and Android versions without gesture progress.
        @Override public void handleOnBackPressed() { send("commit", null); }
    };

    @Override public void load() {
        getActivity().getOnBackPressedDispatcher().addCallback(getActivity(), callback);
    }

    @PluginMethod public void setEnabled(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", false);
        getActivity().runOnUiThread(() -> {
            if (disposed) return;
            callback.setEnabled(enabled);
            call.resolve();
        });
    }

    @Override protected void handleOnDestroy() {
        disposed = true;
        callback.remove();
    }
}
