package it.bionicco.refezione;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import java.util.HashMap;
import java.util.Map;
import org.junit.Test;

public class SchoolMenuMessagingServiceTest {
    @Test
    public void validatesPresentationAndRoutingFields() {
        Map<String, String> data = validData();
        assertTrue(SchoolMenuMessagingService.isValidMenu(data));
        data.put("kind", "NO_FUTURE_MENU");
        assertTrue(SchoolMenuMessagingService.isValidMenu(data));
        data.put("menuDate", "2026-02-29");
        assertFalse(SchoolMenuMessagingService.isValidMenu(data));
        data.put("menuDate", "2028-02-29");
        assertTrue(SchoolMenuMessagingService.isValidMenu(data));
        data.put("schoolId", "01");
        assertFalse(SchoolMenuMessagingService.isValidMenu(data));
        data.put("schoolId", "12");
        data.put("deliveryId", "../x");
        assertFalse(SchoolMenuMessagingService.isValidMenu(data));
        data.put("deliveryId", "delivery-12");
        data.put("largeBody", " \n");
        assertFalse(SchoolMenuMessagingService.isValidMenu(data));
        data.remove("largeBody");
        assertFalse(SchoolMenuMessagingService.isValidMenu(data));
    }

    @Test
    public void usesSeparateNotificationTagsBySchoolDateAndKind() {
        Map<String, String> data = validData();
        String first = SchoolMenuMessagingService.notificationTag(data);
        data.put("schoolId", "13");
        String otherSchool = SchoolMenuMessagingService.notificationTag(data);
        assertNotEquals(first, otherSchool);
        data.put("menuDate", "2026-12-19");
        String otherDate = SchoolMenuMessagingService.notificationTag(data);
        assertNotEquals(otherSchool, otherDate);
        data.put("kind", "NO_FUTURE_MENU");
        assertNotEquals(otherDate, SchoolMenuMessagingService.notificationTag(data));
    }

    private Map<String, String> validData() {
        Map<String, String> data = new HashMap<>();
        data.put("presentation", "school_menu_v1");
        data.put("schemaVersion", "1");
        data.put("kind", "MENU");
        data.put("schoolId", "12");
        data.put("menuDate", "2026-12-18");
        data.put("deliveryId", "delivery-12");
        data.put("title", "Menu del giorno");
        data.put("body", "giorno 18/12/2026");
        data.put("largeBody", "Mensa 12\nPasta");
        return data;
    }
}
