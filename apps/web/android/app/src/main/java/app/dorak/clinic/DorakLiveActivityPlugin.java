package app.dorak.clinic;

import android.Manifest;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Same JS API as the iOS plugin: start / update / end the patient's live status outside the app.
 * On Android it is one ongoing notification; FCM data messages keep it current when the app is closed
 * (see LiveMessagingService), so the device token used for updates is the normal FCM token.
 */
@CapacitorPlugin(
    name = "DorakLiveActivity",
    permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class DorakLiveActivityPlugin extends Plugin {

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject r = new JSObject();
        r.put("available", true);
        r.put("platform", "android");
        call.resolve(r);
    }

    @PluginMethod
    public void start(PluginCall call) {
        // Android 13+ asks for notifications the first time; older versions allow them by default
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "afterPermission");
            return;
        }
        showFrom(call, false);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (getPermissionState("notifications") == PermissionState.GRANTED) showFrom(call, false);
        else resolve(call, false);
    }

    @PluginMethod
    public void update(PluginCall call) {
        showFrom(call, call.getBoolean("alert", false));
    }

    @PluginMethod
    public void end(PluginCall call) {
        LiveNotification.end(getContext());
        resolve(call, false);
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        LiveNotification.setEnabled(getContext(), call.getBoolean("enabled", true));
        call.resolve();
    }

    private void showFrom(PluginCall call, boolean alert) {
        JSObject state = call.getObject("state");
        if (state == null) {
            call.reject("bad_state");
            return;
        }
        LiveNotification.show(getContext(), state, alert);
        resolve(call, LiveNotification.enabled(getContext()));
    }

    private void resolve(PluginCall call, boolean started) {
        JSObject r = new JSObject();
        r.put("started", started);
        call.resolve(r);
    }
}
