package me.fracton.app.live;

import android.graphics.Color;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.DateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;

/**
 * What the web app handed over: the active doses with their phase boundaries,
 * plus the person's choices. Phase and time left are worked out here from the
 * boundaries, so the notification and widget stay right while the app sleeps.
 */
final class LiveState {
    static final String[] PHASES = {"Onset", "Come-up", "Peak", "Offset"};
    static final String[] NEXT_PHASES = {"Come-up", "Peak", "Offset", "Baseline"};

    static final class Item {
        String name;
        String dose;
        int color;
        long[] bounds;
        String experience;
        String href;

        boolean activeAt(long now) {
            return now >= bounds[0] && now < bounds[4];
        }

        String phaseAt(long now) {
            for (int i = 0; i < 4; i++) {
                if (now >= bounds[i] && now < bounds[i + 1]) return PHASES[i];
            }
            return now < bounds[0] ? "Upcoming" : "Ended";
        }

        long endsAt() {
            return bounds[4];
        }

        /** "Offset in 1h 20m": how long is left of the current phase, as the experience page says it. */
        String nextAt(long now) {
            for (int i = 0; i < 4; i++) {
                if (now >= bounds[i] && now < bounds[i + 1]) return NEXT_PHASES[i] + " in " + eta(bounds[i + 1] - now);
            }
            return "";
        }

        /** One line from the chosen fields: name, dose, phase, next, left, ends. */
        String describe(long now, List<String> fields) {
            StringBuilder out = new StringBuilder();
            for (String field : fields) {
                String part;
                switch (field) {
                    case "name": part = name; break;
                    case "dose": part = dose; break;
                    case "phase": part = phaseAt(now); break;
                    case "next": part = nextAt(now); break;
                    case "left": part = span(endsAt() - now) + " left"; break;
                    case "ends": part = "ends " + clock(endsAt()); break;
                    default: part = "";
                }
                if (part == null || part.isEmpty()) continue;
                if (out.length() > 0) out.append(" · ");
                out.append(part);
            }
            return out.toString();
        }
    }

    /** One substance line of the experience chart: summed dose curve, phase changes and doses. */
    static final class ChartLine {
        String name;
        int color;
        long[] times = new long[0];
        float[] values = new float[0];
        long[] phases = new long[0];
        long[] doseTimes = new long[0];
        float[] doseValues = new float[0];
        boolean[] doseScaled = new boolean[0];
        /** Live-logged doses as [start, end]; the line splits at "now" while one is running. */
        long[][] live = new long[0][];
        long start;

        boolean liveAt(long now) {
            for (long[] range : live) if (now >= range[0] && now <= range[1]) return true;
            return false;
        }

        float valueAt(long time) {
            if (times.length == 0 || time < times[0] || time > times[times.length - 1]) return 0f;
            for (int i = 1; i < times.length; i++) {
                if (time <= times[i]) {
                    long span = times[i] - times[i - 1];
                    if (span <= 0) return values[i];
                    return values[i - 1] + (values[i] - values[i - 1]) * (time - times[i - 1]) / (float) span;
                }
            }
            return values[values.length - 1];
        }
    }

    final List<Item> items = new ArrayList<>();
    /** The experience chart per experience href, as the app draws it. */
    final java.util.Map<String, List<ChartLine>> charts = new java.util.HashMap<>();
    boolean notification;
    boolean widget;
    String theme = "dark";
    boolean lockScreenNames;
    String widgetSize = "medium";
    int widgetOpacity = 100;
    String widgetTap = "expand";
    String widgetVisual = "dot";
    /** What the tapped-open card draws for each substance: "graph" or "bars". */
    String widgetPanel = "graph";
    List<String> widgetFields = new ArrayList<>(java.util.Arrays.asList("phase", "next"));
    String widgetLead = "longest";
    boolean widgetExtra = true;
    int accent = Color.parseColor("#3a9fe8");

    static LiveState parse(String json) {
        LiveState state = new LiveState();
        if (json == null) return state;
        try {
            JSONObject root = new JSONObject(json);
            state.notification = root.optBoolean("notification", false);
            state.widget = root.optBoolean("widget", false);
            state.theme = root.optString("theme", "dark");
            state.accent = parseColor(root.optString("accent"), state.accent);
            state.lockScreenNames = root.optBoolean("lockScreenNames", false);
            state.widgetSize = root.optString("widgetSize", "medium");
            state.widgetOpacity = root.optInt("widgetOpacity", 100);
            state.widgetTap = root.optString("widgetTap", "expand");
            JSONObject display = root.optJSONObject("widgetDisplay");
            if (display != null) {
                state.widgetVisual = display.optString("visual", "dot");
                state.widgetPanel = "bars".equals(display.optString("panel", "graph")) ? "bars" : "graph";
                state.widgetLead = display.optString("lead", "longest");
                state.widgetExtra = display.optBoolean("extra", true);
                JSONArray fields = display.optJSONArray("fields");
                if (fields != null && fields.length() > 0) {
                    state.widgetFields.clear();
                    for (int f = 0; f < fields.length(); f++) state.widgetFields.add(fields.getString(f));
                }
            }
            JSONArray chartList = root.optJSONArray("charts");
            if (chartList != null) {
                for (int c = 0; c < chartList.length(); c++) {
                    JSONObject chart = chartList.getJSONObject(c);
                    JSONArray lines = chart.optJSONArray("substances");
                    if (lines == null) continue;
                    List<ChartLine> parsed = new ArrayList<>();
                    for (int l = 0; l < lines.length(); l++) parsed.add(parseLine(lines.getJSONObject(l), state.accent));
                    state.charts.put(chart.optString("href", ""), parsed);
                }
            }
            JSONArray list = root.optJSONArray("substances");
            if (list == null) return state;
            for (int i = 0; i < list.length(); i++) {
                JSONObject raw = list.getJSONObject(i);
                JSONArray bounds = raw.optJSONArray("bounds");
                if (bounds == null || bounds.length() < 5) continue;
                Item item = new Item();
                item.name = raw.optString("name", "Dose");
                item.dose = raw.optString("dose", "");
                item.color = parseColor(raw.optString("color"), state.accent);
                item.experience = raw.optString("experience", "");
                item.href = raw.optString("href", "/journal/");
                item.bounds = new long[5];
                for (int b = 0; b < 5; b++) item.bounds[b] = bounds.getLong(b);
                state.items.add(item);
            }
        } catch (Exception ignored) {
            // A malformed payload shows nothing rather than crashing the service.
        }
        return state;
    }

    /** Active right now, the one that lasts longest first (it decides when the night is over). */
    List<Item> active(long now) {
        List<Item> result = new ArrayList<>();
        for (Item item : items) if (item.activeAt(now)) result.add(item);
        result.sort((a, b) -> Long.compare(b.endsAt(), a.endsAt()));
        return result;
    }

    /** The substance the widget leads with: lasts longest (default) or taken last. */
    Item lead(List<Item> active) {
        Item main = active.get(0);
        if (!"latest".equals(widgetLead)) return main;
        for (Item item : active) if (item.bounds[0] > main.bounds[0]) main = item;
        return main;
    }

    /** Same as the experience page: "45m", "1h 20m" (rounded up). */
    static String eta(long ms) {
        long minutes = Math.max(0, (long) Math.ceil(ms / 60000.0));
        long hours = minutes / 60;
        long rest = minutes % 60;
        if (hours == 0) return minutes + "m";
        return rest > 0 ? hours + "h " + rest + "m" : hours + "h";
    }

    /** Where a tap goes: the experience if everything belongs to one, else the Journal. */
    static String hrefFor(List<Item> active) {
        if (active.isEmpty()) return "/journal/";
        String first = active.get(0).href;
        for (Item item : active) if (!item.href.equals(first)) return "/journal/";
        return first;
    }

    /** Same wording as the app: "45 min", "1 h 20 min", "2 h". */
    static String span(long ms) {
        long minutes = Math.max(0, Math.round(ms / 60000.0));
        long hours = minutes / 60;
        long rest = minutes % 60;
        if (hours == 0) return rest + " min";
        return rest > 0 ? hours + " h " + rest + " min" : hours + " h";
    }

    /** Compact form for the widget and the status-bar chip: "45m", "1h 20m". */
    static String shortSpan(long ms) {
        long minutes = Math.max(0, Math.round(ms / 60000.0));
        long hours = minutes / 60;
        long rest = minutes % 60;
        if (hours == 0) return rest + "m";
        return rest > 0 ? hours + "h " + rest + "m" : hours + "h";
    }

    static String clock(long timestamp) {
        return DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date(timestamp));
    }

    private static ChartLine parseLine(JSONObject raw, int fallback) throws org.json.JSONException {
        ChartLine line = new ChartLine();
        line.name = raw.optString("name", "");
        line.color = parseColor(raw.optString("color"), fallback);
        line.start = raw.optLong("start", 0);
        JSONArray points = raw.optJSONArray("points");
        if (points != null) {
            line.times = new long[points.length()];
            line.values = new float[points.length()];
            for (int i = 0; i < points.length(); i++) {
                JSONArray point = points.getJSONArray(i);
                line.times[i] = point.getLong(0);
                line.values[i] = (float) point.getDouble(1);
            }
        }
        JSONArray phases = raw.optJSONArray("phases");
        if (phases != null) {
            line.phases = new long[phases.length()];
            for (int i = 0; i < phases.length(); i++) line.phases[i] = phases.getLong(i);
        }
        JSONArray doses = raw.optJSONArray("doses");
        if (doses != null) {
            line.doseTimes = new long[doses.length()];
            line.doseValues = new float[doses.length()];
            line.doseScaled = new boolean[doses.length()];
            for (int i = 0; i < doses.length(); i++) {
                JSONArray dose = doses.getJSONArray(i);
                line.doseTimes[i] = dose.getLong(0);
                line.doseValues[i] = (float) dose.getDouble(1);
                line.doseScaled[i] = dose.optInt(2, 1) == 1;
            }
        }
        JSONArray live = raw.optJSONArray("live");
        if (live != null) {
            line.live = new long[live.length()][];
            for (int i = 0; i < live.length(); i++) {
                JSONArray range = live.getJSONArray(i);
                line.live[i] = new long[] { range.getLong(0), range.getLong(1) };
            }
        }
        return line;
    }

    private static int parseColor(String value, int fallback) {
        try {
            return value == null || value.isEmpty() ? fallback : Color.parseColor(value);
        } catch (IllegalArgumentException exception) {
            return fallback;
        }
    }
}
