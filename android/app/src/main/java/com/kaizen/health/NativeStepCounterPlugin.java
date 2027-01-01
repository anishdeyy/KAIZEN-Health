package com.kaizen.health;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.os.Build;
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
                notifyListeners("stepsUpdated", payload);
            }
        };

        IntentFilter filter = new IntentFilter(StepCounterService.ACTION_STEPS_UPDATED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getContext().registerReceiver(stepsReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getContext().registerReceiver(stepsReceiver, filter);
        }

        // Automatically resume 24/7 hardware step service when already permitted
        if (
            StepCounterStore.isTrackingEnabled(getContext())
                && hasActivityPermission()
                && hasStepHardwareSensor()
        ) {
            startServiceSafely();
        }
    }

    private void startServiceSafely() {
        Intent serviceIntent = new Intent(getContext(), StepCounterService.class);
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

    private boolean hasStepHardwareSensor() {
        SensorManager sm = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        if (sm == null) return false;
        return sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null
            || sm.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR) != null;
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
        requestAllPermissions(call, "permissionsCallback");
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
        res.put("hasSensor", hasStepHardwareSensor());
        res.put("tracking", StepCounterStore.isTrackingEnabled(getContext()));
        res.put("steps", StepCounterStore.getTodaySteps(getContext()));
        res.put("date", StepCounterStore.getTodayLocalDate());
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
        startServiceSafely();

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
}
