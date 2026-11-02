package it.bionicco.refezione;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

@CapacitorPlugin(name = "PushTopics")
public class PushTopicsPlugin extends Plugin {
    @PluginMethod
    public void isConfigured(PluginCall call) {
        JSObject result = new JSObject();
        result.put("configured", !FirebaseApp.getApps(getContext()).isEmpty());
        call.resolve(result);
    }

    @PluginMethod
    public void subscribe(PluginCall call) { changeTopic(call, true); }

    @PluginMethod
    public void unsubscribe(PluginCall call) { changeTopic(call, false); }

    private void changeTopic(PluginCall call, boolean subscribe) {
        String topic = call.getString("topic");
        if (topic == null || topic.isEmpty()) {
            call.reject("Topic required");
            return;
        }
        if (FirebaseApp.getApps(getContext()).isEmpty()) {
            call.reject("Firebase not configured");
            return;
        }
        try {
            (subscribe ? FirebaseMessaging.getInstance().subscribeToTopic(topic)
                       : FirebaseMessaging.getInstance().unsubscribeFromTopic(topic))
                .addOnCompleteListener(task -> {
                    if (task.isSuccessful()) call.resolve();
                    else call.reject("Topic update failed", task.getException());
                });
        } catch (Exception error) {
            call.reject("Topic update failed", error);
        }
    }
}
