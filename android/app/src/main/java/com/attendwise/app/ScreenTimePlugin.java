package com.attendwise.app;

import android.app.AppOpsManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Process;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.Calendar;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Reads per-app foreground time using Android UsageStatsManager. Read-only. */
@CapacitorPlugin(name = "ScreenTime")
public class ScreenTimePlugin extends Plugin {

    @PluginMethod
    public void hasPermission(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", hasUsageAccess());
        call.resolve(result);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
        try {
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception error) {
            call.reject("Could not open Usage Access settings: " + error.getMessage());
        }
    }

    @PluginMethod
    public void getUsageForDate(PluginCall call) {
        String date = call.getString("date");
        if (date == null || !date.matches("\\d{4}-\\d{2}-\\d{2}")) {
            call.reject("A valid date is required");
            return;
        }
        if (!hasUsageAccess()) {
            call.reject("Usage access is not granted");
            return;
        }
        JSObject result = new JSObject();
        result.put("date", date);
        result.put("apps", appsForDate(date));
        call.resolve(result);
    }

    @PluginMethod
    public void getUsageRange(PluginCall call) {
        String from = call.getString("from");
        String to = call.getString("to");
        if (from == null || to == null || !from.matches("\\d{4}-\\d{2}-\\d{2}") || !to.matches("\\d{4}-\\d{2}-\\d{2}")) {
            call.reject("Valid from and to dates are required");
            return;
        }
        if (!hasUsageAccess()) {
            call.reject("Usage access is not granted");
            return;
        }
        JSArray days = new JSArray();
        Calendar cursor = calendarFor(from);
        Calendar end = calendarFor(to);
        int guard = 0;
        while (!cursor.after(end) && guard++ < 60) {
            String date = String.format("%04d-%02d-%02d",
                    cursor.get(Calendar.YEAR), cursor.get(Calendar.MONTH) + 1, cursor.get(Calendar.DAY_OF_MONTH));
            JSObject day = new JSObject();
            day.put("date", date);
            day.put("apps", appsForDate(date));
            days.put(day);
            cursor.add(Calendar.DAY_OF_YEAR, 1);
        }
        JSObject result = new JSObject();
        result.put("days", days);
        call.resolve(result);
    }

    private boolean hasUsageAccess() {
        AppOpsManager ops = (AppOpsManager) getContext().getSystemService(Context.APP_OPS_SERVICE);
        if (ops == null) return false;
        int mode = ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), getContext().getPackageName());
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    private Calendar calendarFor(String date) {
        String[] parts = date.split("-");
        Calendar calendar = Calendar.getInstance();
        calendar.clear();
        calendar.set(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]) - 1, Integer.parseInt(parts[2]), 0, 0, 0);
        return calendar;
    }

    private JSArray appsForDate(String date) {
        Calendar startCalendar = calendarFor(date);
        long start = startCalendar.getTimeInMillis();
        startCalendar.add(Calendar.DAY_OF_YEAR, 1);
        long end = startCalendar.getTimeInMillis();

        UsageStatsManager manager = (UsageStatsManager) getContext().getSystemService(Context.USAGE_STATS_SERVICE);
        JSArray apps = new JSArray();
        if (manager == null) return apps;

        List<UsageStats> stats = manager.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, start, end);
        if (stats == null) return apps;

        Map<String, Long> minutesByPackage = new LinkedHashMap<>();
        for (UsageStats stat : stats) {
            long minutes = Math.round(stat.getTotalTimeInForeground() / 60000.0);
            if (minutes <= 0) continue;
            String key = stat.getPackageName();
            minutesByPackage.put(key, minutesByPackage.getOrDefault(key, 0L) + minutes);
        }

        PackageManager packageManager = getContext().getPackageManager();
        for (Map.Entry<String, Long> entry : minutesByPackage.entrySet()) {
            String label = entry.getKey();
            try {
                ApplicationInfo info = packageManager.getApplicationInfo(entry.getKey(), 0);
                label = packageManager.getApplicationLabel(info).toString();
            } catch (PackageManager.NameNotFoundException ignored) {
            }
            JSObject app = new JSObject();
            app.put("packageName", entry.getKey());
            app.put("appLabel", label);
            app.put("minutes", entry.getValue());
            apps.put(app);
        }
        return apps;
    }
}
