package it.bionicco.refezione;

import com.getcapacitor.BridgeActivity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;

public class MainActivity extends BridgeActivity {
    // Must match the channelId sent by the backend and the manifest default.
    static final String SCHOOL_MENUS_CHANNEL = "school_menus_v1";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PushTopicsPlugin.class);
        super.onCreate(savedInstanceState);
        createSchoolMenusChannel(this);
    }

    // Creating an existing channel is a no-op, so the user's own channel settings
    // (silenced, sound, importance) are never overwritten.
    static void createSchoolMenusChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
            SCHOOL_MENUS_CHANNEL, "Menu delle mense", NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription("Menu del giorno delle mense scelte");
        channel.setSound(
            schoolMenuSound(context),
            new AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .build());
        manager.createNotificationChannel(channel);
    }

    static Uri schoolMenuSound(Context context) {
        return Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/" + R.raw.bubble);
    }
}
