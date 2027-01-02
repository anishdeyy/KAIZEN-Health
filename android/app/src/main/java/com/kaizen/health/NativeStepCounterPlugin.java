package com.kaizen.health;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONException;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "NativeStepCounter",
    permissions = {
        @Permission(
            alias = "activity",
            strings = { "android.permission.ACTIVITY_RECOGNITION" }
        ),
        @Permission(
            alias = "notifications",
            strings = { "android.permission.POST_NOTIFICATIONS" }
        ),
        @Permission(
            alias = "location",
            strings = {
                "android.permission.ACCESS_FINE_LOCATION",
                "android.permission.ACCESS_COARSE_LOCATION"
            }
        )
    }
)
public class NativeStepCounterPlugin extends Plugin {

    private BroadcastReceiver stepsReceiver;

    @Override
    public void load() {
        super.load();
        stepsReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent == null) return;
                int steps = intent.getIntExtra(
                    StepCounterService.EXTRA_STEPS,
                    StepCounterStore.getTodaySteps(getContext())
                );
                String date = intent.getStringExtra(StepCounterService.EXTRA_DATE);
                if (date == null || date.isEmpty()) {
                    date = StepCounterStore.getTodayLocalDate();
                }
                JSObject payload = new JSObject();
                payload.put("steps", steps);
                payload.put("date", date);
                payload.put("walkActive", intent.getBooleanExtra(StepCounterService.EXTRA_WALK_ACTIVE, false));
                payload.put("walkPaused", intent.getBooleanExtra(StepCounterService.EXTRA_WALK_PAUSED, false));
                payload.put("walkSteps", intent.getIntExtra(StepCounterService.EXTRA_WALK_STEPS, 0));
                payload.put("walkGpsEnabled", intent.getBooleanExtra(StepCounterService.EXTRA_WALK_GPS_ENABLED, true));
                payload.put("walkGpsLocked", intent.getBooleanExtra(StepCounterService.EXTRA_WALK_GPS_LOCKED, false));
                payload.put("walkDistanceKm", intent.getDoubleExtra(StepCounterService.EXTRA_WALK_DISTANCE_KM, 0.0));
                payload.put("walkDurationSec", intent.getIntExtra(StepCounterService.EXTRA_WALK_DURATION_SEC, 0));
                payload.put("walkPaceStr", intent.getStringExtra(StepCounterService.EXTRA_WALK_PACE));
                payload.put("walkRoutePoints", intent.getStringExtra(StepCounterService.EXTRA_WALK_ROUTE));
                payload.put(
                    "stoppedFromNotification",
                    intent.getBooleanExtra(StepCounterService.EXTRA_STOPPED_FROM_NOTIF, false)
                );
                notifyListeners("stepsUpdated", payload);
            }
        };

        IntentFilter filter = new IntentFilter(StepCounterService.ACTION_STEPS_UPDATED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getContext().registerReceiver(stepsReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getContext().registerReceiver(stepsReceiver, filter);
        }

        // Auto-start 24/7 hardware step service on launch when permissions are granted
        if (hasActivityPermission() && hasNotificationPermission() && hasStepHardwareSensor()) {
            StepCounterStore.setTrackingEnabled(getContext(), true);
            startServiceSafely(new Intent(getContext(), StepCounterService.class));
        }
    }

    private void startServiceSafely(Intent serviceIntent) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                getContext().startForegroundService(serviceIntent);
            } else {
                getContext().startService(serviceIntent);
            }
        } catch (Exception ignored) {
            // Ignored if OS defers foreground start
        }
    }

    @Override
    protected void handleOnDestroy() {
        if (stepsReceiver != null) {
            try {
                getContext().unregisterReceiver(stepsReceiver);
            } catch (IllegalArgumentException ignored) {
                // Already unregistered
            }
            stepsReceiver = null;
        }
        super.handleOnDestroy();
    }

    private boolean hasActivityPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return true;
        }
        return ContextCompat.checkSelfPermission(
            getContext(),
            "android.permission.ACTIVITY_RECOGNITION"
        ) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasNotificationPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return true;
        }
        return ContextCompat.checkSelfPermission(
            getContext(),
            "android.permission.POST_NOTIFICATIONS"
        ) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasLocationPermission() {
        return ContextCompat.checkSelfPermission(
            getContext(),
            "android.permission.ACCESS_FINE_LOCATION"
        ) == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(
                getContext(),
                "android.permission.ACCESS_COARSE_LOCATION"
            ) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean hasStepHardwareSensor() {
        SensorManager sm = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        if (sm == null) return false;
        return sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null
            || sm.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR) != null;
    }

    @PluginMethod
    public void requestLocationPermission(PluginCall call) {
        if (hasLocationPermission()) {
            JSObject res = new JSObject();
            res.put("locationGranted", true);
            call.resolve(res);
            return;
        }
        requestPermissionForAliases(
            new String[] { "location" },
            call,
            "locationPermCallback"
        );
    }

    @PermissionCallback
    private void locationPermCallback(PluginCall call) {
        JSObject res = new JSObject();
        res.put("locationGranted", hasLocationPermission());
        call.resolve(res);
    }

    @PluginMethod
    public void setWalkGpsEnabled(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", true);
        StepCounterStore.WalkSnapshot snap = StepCounterStore.setWalkGpsEnabled(getContext(), enabled);
        if (StepCounterStore.isWalkActive(getContext())) {
            Intent serviceIntent = new Intent(getContext(), StepCounterService.class);
            serviceIntent.setAction(StepCounterService.ACTION_SET_GPS_ENABLED);
            serviceIntent.putExtra(StepCounterService.EXTRA_GPS_ENABLED, enabled);
            startServiceSafely(serviceIntent);
        }
        call.resolve(toWalkJson(snap));
    }

    private boolean isIgnoringBatteryOptimizations() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        if (pm == null) return true;
        return pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    @PluginMethod
    @Override
    public void requestPermissions(PluginCall call) {
        boolean needActivity = !hasActivityPermission();
        boolean needNotif = !hasNotificationPermission();
        if (!needActivity && !needNotif) {
            JSObject res = new JSObject();
            res.put("granted", true);
            res.put("activity", "granted");
            res.put("notifications", "granted");
            call.resolve(res);
            return;
        }
        requestPermissionForAliases(
            new String[] { "activity", "notifications" },
            call,
            "permissionsCallback"
        );
    }

    @PermissionCallback
    private void permissionsCallback(PluginCall call) {
        boolean actGranted = hasActivityPermission();
        boolean notifGranted = hasNotificationPermission();
        JSObject res = new JSObject();
        res.put("granted", actGranted);
        res.put("activity", actGranted ? "granted" : "denied");
        res.put("notifications", notifGranted ? "granted" : "denied");
        call.resolve(res);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject res = new JSObject();
        res.put("granted", hasActivityPermission());
        res.put("notificationsGranted", hasNotificationPermission());
        res.put("locationGranted", hasLocationPermission());
        res.put("batteryOptimizationIgnored", isIgnoringBatteryOptimizations());
        res.put("hasSensor", hasStepHardwareSensor());
        res.put("tracking", StepCounterStore.isTrackingEnabled(getContext()));
        res.put("steps", StepCounterStore.getTodaySteps(getContext()));
        res.put("date", StepCounterStore.getTodayLocalDate());
        call.resolve(res);
    }

    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || isIgnoringBatteryOptimizations()) {
            JSObject res = new JSObject();
            res.put("ignored", true);
            call.resolve(res);
            return;
        }
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
            } catch (Exception ignored) {
                // Ignore cleanly
            }
        }
        JSObject res = new JSObject();
        res.put("ignored", isIgnoringBatteryOptimizations());
        call.resolve(res);
    }

    @PluginMethod
    public void getTodaySteps(PluginCall call) {
        JSObject res = new JSObject();
        res.put("steps", StepCounterStore.getTodaySteps(getContext()));
        res.put("date", StepCounterStore.getTodayLocalDate());
        res.put("tracking", StepCounterStore.isTrackingEnabled(getContext()));
        res.put("hasSensor", hasStepHardwareSensor());
        res.put("granted", hasActivityPermission());
        call.resolve(res);
    }

    @PluginMethod
    public void startBackgroundTracking(PluginCall call) {
        if (!hasActivityPermission()) {
            call.reject("ACTIVITY_RECOGNITION permission is required.", "PERMISSION_REQUIRED");
            return;
        }
        if (!hasNotificationPermission()) {
            requestPermissionForAliases(
                new String[] { "notifications" },
                call,
                "notifBeforeStartCallback"
            );
            return;
        }
        completeStartBackgroundTracking(call);
    }

    @PermissionCallback
    private void notifBeforeStartCallback(PluginCall call) {
        // Proceed cleanly even if user declined notifications on this device
        completeStartBackgroundTracking(call);
    }

    private void completeStartBackgroundTracking(PluginCall call) {
        if (!hasStepHardwareSensor()) {
            call.reject("Hardware step sensor not available on this device.", "NO_SENSOR");
            return;
        }

        StepCounterStore.setTrackingEnabled(getContext(), true);
        startServiceSafely(new Intent(getContext(), StepCounterService.class));

        JSObject res = new JSObject();
        res.put("started", true);
        res.put("steps", StepCounterStore.getTodaySteps(getContext()));
        res.put("date", StepCounterStore.getTodayLocalDate());
        call.resolve(res);
    }

    @PluginMethod
    public void stopBackgroundTracking(PluginCall call) {
        StepCounterStore.setTrackingEnabled(getContext(), false);
        Intent serviceIntent = new Intent(getContext(), StepCounterService.class);
        getContext().stopService(serviceIntent);

        JSObject res = new JSObject();
        res.put("stopped", true);
        call.resolve(res);
    }

    @PluginMethod
    public void startLiveWalk(PluginCall call) {
        if (!hasLocationPermission() || !hasActivityPermission() || !hasNotificationPermission()) {
            requestPermissionForAliases(
                new String[] { "activity", "notifications", "location" },
                call,
                "startLiveWalkPermsCallback"
            );
            return;
        }
        launchLiveWalkService(call);
    }

    @PermissionCallback
    private void startLiveWalkPermsCallback(PluginCall call) {
        launchLiveWalkService(call);
    }

    private void launchLiveWalkService(PluginCall call) {
        double heightCm = call.getDouble("heightCm", 170.0);
        boolean gpsEnabled = call.getBoolean("gpsEnabled", hasLocationPermission());
        StepCounterStore.setTrackingEnabled(getContext(), true);
        StepCounterStore.WalkSnapshot snap = StepCounterStore.startWalk(getContext(), heightCm, gpsEnabled);

        Intent serviceIntent = new Intent(getContext(), StepCounterService.class);
        serviceIntent.setAction(StepCounterService.ACTION_START_WALK);
        serviceIntent.putExtra(StepCounterService.EXTRA_HEIGHT_CM, heightCm);
        serviceIntent.putExtra(StepCounterService.EXTRA_GPS_ENABLED, gpsEnabled);
        startServiceSafely(serviceIntent);

        call.resolve(toWalkJson(snap));
    }

    @PluginMethod
    public void pauseLiveWalk(PluginCall call) {
        StepCounterStore.WalkSnapshot snap = StepCounterStore.pauseWalk(getContext());
        Intent serviceIntent = new Intent(getContext(), StepCounterService.class);
        serviceIntent.setAction(StepCounterService.ACTION_PAUSE_WALK);
        startServiceSafely(serviceIntent);
        call.resolve(toWalkJson(snap));
    }

    @PluginMethod
    public void resumeLiveWalk(PluginCall call) {
        StepCounterStore.WalkSnapshot snap = StepCounterStore.resumeWalk(getContext());
        Intent serviceIntent = new Intent(getContext(), StepCounterService.class);
        serviceIntent.setAction(StepCounterService.ACTION_RESUME_WALK);
        startServiceSafely(serviceIntent);
        call.resolve(toWalkJson(snap));
    }

    @PluginMethod
    public void stopLiveWalk(PluginCall call) {
        StepCounterStore.WalkSnapshot snap = StepCounterStore.stopWalk(getContext(), false);
        Intent serviceIntent = new Intent(getContext(), StepCounterService.class);
        serviceIntent.setAction(StepCounterService.ACTION_STOP_WALK);
        startServiceSafely(serviceIntent);
        call.resolve(toWalkJson(snap));
    }

    @PluginMethod
    public void getLiveWalkState(PluginCall call) {
        StepCounterStore.WalkSnapshot snap = StepCounterStore.getWalkSnapshot(getContext());
        call.resolve(toWalkJson(snap));
    }

    @PluginMethod
    public void consumePendingWalkSave(PluginCall call) {
        String raw = StepCounterStore.consumePendingWalkSaveJson(getContext());
        if (raw == null || raw.isEmpty()) {
            JSObject res = new JSObject();
            res.put("hasPending", false);
            call.resolve(res);
            return;
        }
        try {
            JSONObject obj = new JSONObject(raw);
            JSObject res = new JSObject();
            res.put("hasPending", true);
            res.put("date", obj.optString("date", StepCounterStore.getTodayLocalDate()));
            res.put("todaySteps", obj.optInt("todaySteps", StepCounterStore.getTodaySteps(getContext())));
            res.put("steps", obj.optInt("steps", 0));
            res.put("distanceKm", obj.optDouble("distanceKm", 0.0));
            res.put("durationSec", obj.optInt("durationSec", 0));
            res.put("paceStr", obj.optString("paceStr", "--:--"));
            res.put("routePoints", obj.optString("routePoints", ""));
            res.put("savedAtMs", obj.optLong("savedAtMs", System.currentTimeMillis()));
            call.resolve(res);
        } catch (JSONException e) {
            JSObject res = new JSObject();
            res.put("hasPending", false);
            call.resolve(res);
        }
    }

    private JSObject toWalkJson(StepCounterStore.WalkSnapshot snap) {
        JSObject res = new JSObject();
        res.put("active", snap.active);
        res.put("paused", snap.paused);
        res.put("startedAtMs", snap.startedAtMs);
        res.put("durationSec", snap.durationSec);
        res.put("steps", snap.steps);
        res.put("gpsEnabled", snap.gpsEnabled);
        res.put("gpsLocked", snap.gpsLocked);
        res.put("gpsDistanceKm", snap.gpsDistanceKm);
        res.put("distanceKm", snap.distanceKm);
        res.put("paceStr", snap.paceStr);
        res.put("routePoints", snap.routePoints);
        res.put("locationGranted", hasLocationPermission());
        return res;
    }
}
