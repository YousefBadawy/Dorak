package app.dorak.clinic;

import androidx.annotation.NonNull;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Replaces the push plugin's FCM service (see the manifest) so queue updates reach the live
 * notification even when the app is in the background or closed. Every other message goes to the
 * plugin as before.
 */
public class LiveMessagingService extends MessagingService {

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        Map<String, String> data = message.getData();
        if (!"queue_update".equals(data.get("type"))) {
            super.onMessageReceived(message);
            return;
        }
        if ("end".equals(data.get("event"))) {
            LiveNotification.end(this);
            return;
        }
        try {
            String content = data.get("content");
            if (content != null) LiveNotification.show(this, new JSONObject(content), message.getPriority() == RemoteMessage.PRIORITY_HIGH);
        } catch (JSONException ignored) {
            // a malformed update is dropped; the next one replaces it
        }
    }
}
