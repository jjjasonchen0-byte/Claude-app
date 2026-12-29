package app.meetfair.meet;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.provider.CalendarContract;
import android.provider.CalendarContract.Events;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** "Add to calendar": the phone's calendar app opens with the meetup filled in, to look over and save there. */
@CapacitorPlugin(name = "MeetCalendar")
public class CalendarPlugin extends Plugin {

    @PluginMethod
    public void add(PluginCall call) {
        Intent event = new Intent(Intent.ACTION_INSERT, Events.CONTENT_URI)
            .putExtra(Events.TITLE, call.getString("title"))
            .putExtra(Events.EVENT_LOCATION, call.getString("location"))
            .putExtra(Events.DESCRIPTION, call.getString("notes"))
            .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, call.getLong("start", 0L))
            .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, call.getLong("end", 0L));
        try {
            getActivity().startActivity(event);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No calendar app");
        }
    }
}
