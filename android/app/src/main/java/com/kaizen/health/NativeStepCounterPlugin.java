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
                payload.put("walkSteps", intent.getIntExtra(StepCounterService.EXTRA_WALK_STEPS, 0));
                payload.put("walkDistanceKm", intent.getDoubleExtra(StepCounterService.EXTRA_WALK_DISTANCE_KM, 0.0));
                payload.put("walkDurationSec", intent.getIntExtra(StepCounterService.EXTRA_WALK_DURATION_SEC, 0));
                payload.put("walkPaceStr", intent.getStringExtra(StepCounterService.EXTRA_WALK_PACE));
                payload.put("walkRoutePoints", intent.getStringExtra(StepCounterService.EXTRA_WALK_ROUTE));
                notifyListeners("stepsUpdated", payload);
            }
        };

        IntentFilter filter = new IntentFilter(StepCounterService.ACTION_STEPS_UPDATED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getContext().registerReceiver(stepsReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getContext().registerReceiver(stepsReceiver, filter);
        }

        // Automatically start 24/7 hardware step service on launch whenever permitted
        if (hasActivityPermission() && hasStepHardwareSensor()) {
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
                // Ignore if device restricts settings intent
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
        if (!hasLocationPermission() || !hasActivityPermission()) {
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
        // Start even if only activity or only location was granted
        launchLiveWalkService(call);
    }

    private void launchLiveWalkService(PluginCall call) {
        double heightCm = call.getDouble("heightCm", 170.0);
        StepCounterStore.setTrackingEnabled(getContext(), true);
        Intent serviceIntent = new Intent(getContext(), StepCounterService.class);
        serviceIntent.setAction(StepCounterService.ACTION_START_WALK);
        serviceIntent.putExtra(StepCounterService.EXTRA_HEIGHT_CM, heightCm);
        startServiceSafely(serviceIntent);

        StepCounterStore.WalkSnapshot snap = StepCounterStore.startWalk(getContext(), heightCm);
        call.resolve(toWalkJson(snap));
    }

    @PluginMethod
    public void stopLiveWalk(PluginCall call) {
        StepCounterStore.WalkSnapshot snap = StepCounterStore.stopWalk(getContext());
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

    private JSObject toWalkJson(StepCounterStore.WalkSnapshot snap) {
        JSObject res = new JSObject();
        res.put("active", snap.active);
        res.put("startedAtMs", snap.startedAtMs);
        res.put("durationSec", snap.durationSec);
        res.put("steps", snap.steps);
        res.put("gpsDistanceKm", snap.gpsDistanceKm);
        res.put("distanceKm", snap.distanceKm);
        res.put("paceStr", snap.paceStr);
        res.put("routePoints", snap.routePoints);
        res.put("locationGranted", hasLocationPermission());
        return res;
    }
}
