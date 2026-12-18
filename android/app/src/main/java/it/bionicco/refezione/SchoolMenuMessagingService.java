package it.bionicco.refezione;

import android.Manifest;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.google.firebase.messaging.RemoteMessage;
import io.capawesome.capacitorjs.plugins.firebase.messaging.MessagingService;
import java.util.Date;
import java.util.GregorianCalendar;
import java.util.Map;
import java.util.TimeZone;

public class SchoolMenuMessagingService extends MessagingService {
    private static final String PRESENTATION = "school_menu_v1";
    private static final int MENU_NOTIFICATION_ID = 1;

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        Map<String, String> data = message.getData();
        if (message.getNotification() != null || !PRESENTATION.equals(data.get("presentation"))) {
            super.onMessageReceived(message);
            return;
        }
        if (isValidMenu(data)) {
            // The native notification is the sole presentation for this payload, including in the foreground.
            postMenu(data);
        }
    }

    private void postMenu(Map<String, String> data) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return;
        }
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null || !manager.areNotificationsEnabled()) return;

        MainActivity.createSchoolMenusChannel(this);
        String tag = notificationTag(data);
        PendingIntent open = openMenuIntent(data, tag);
        NotificationCompat.Builder notification = new NotificationCompat.Builder(this, MainActivity.SCHOOL_MENUS_CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_school_menu)
            .setColor(ContextCompat.getColor(this, R.color.notification_accent))
            .setContentTitle(data.get("title"))
            .setContentText(data.get("body"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(data.get("largeBody")))
            .setContentIntent(open)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            notification.setSound(MainActivity.schoolMenuSound(this));
        }
        manager.notify(tag, MENU_NOTIFICATION_ID, notification.build());
    }

    private PendingIntent openMenuIntent(Map<String, String> data, String tag) {
        Intent intent = new Intent(this, MainActivity.class)
            .setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP)
            // PendingIntent ignores extras when comparing identity. A distinct action also leaves Capacitor's launch URL empty.
            .setAction(getPackageName() + ".OPEN_MENU:" + tag)
            // Capawesome forwards these extras on both a cold start and an existing activity.
            .putExtra("google.message_id", data.get("deliveryId"))
            .putExtra("schemaVersion", data.get("schemaVersion"))
            .putExtra("kind", data.get("kind"))
            .putExtra("schoolId", data.get("schoolId"))
            .putExtra("menuDate", data.get("menuDate"))
            .putExtra("deliveryId", data.get("deliveryId"));
        return PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static String notificationTag(Map<String, String> data) {
        return "menu:" + data.get("schoolId") + ":" + data.get("menuDate") + ":" + data.get("kind");
    }

    static boolean isValidMenu(Map<String, String> data) {
        String kind = data.get("kind");
        return PRESENTATION.equals(data.get("presentation")) && "1".equals(data.get("schemaVersion")) &&
            ("MENU".equals(kind) || "NO_FUTURE_MENU".equals(kind)) &&
            matches(data.get("schoolId"), "[1-9][0-9]{0,9}") &&
            isRealDate(data.get("menuDate")) &&
            matches(data.get("deliveryId"), "[A-Za-z0-9_-]{1,128}") &&
            hasText(data.get("title")) && hasText(data.get("body")) && hasText(data.get("largeBody"));
    }

    private static boolean matches(String value, String pattern) {
        return value != null && value.matches(pattern);
    }

    private static boolean hasText(String value) {
        return value != null && !value.trim().isEmpty();
    }

    private static boolean isRealDate(String value) {
        if (!matches(value, "[0-9]{4}-[0-9]{2}-[0-9]{2}")) return false;
        int year = Integer.parseInt(value.substring(0, 4));
        if (year < 100) return false;
        int month = Integer.parseInt(value.substring(5, 7));
        int day = Integer.parseInt(value.substring(8, 10));
        GregorianCalendar date = new GregorianCalendar(TimeZone.getTimeZone("UTC"));
        date.setGregorianChange(new Date(Long.MIN_VALUE));
        date.setLenient(false);
        date.clear();
        date.set(year, month - 1, day);
        try {
            date.getTimeInMillis();
            return true;
        } catch (IllegalArgumentException invalidDate) {
            return false;
        }
    }
}
