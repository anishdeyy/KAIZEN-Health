package com.kaizen.health;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.content.ContextCompat;

/**
 * Restores the 24/7 StepCounterService cleanly after device reboot or app update.
 */
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) {
            return;
        }
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
            && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            return;
        }
        if (!StepCounterStore.isTrackingEnabled(context)) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            int granted = ContextCompat.checkSelfPermission(
                context,
                "android.permission.ACTIVITY_RECOGNITION"
            );
            if (granted != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }

        Intent serviceIntent = new Intent(context, StepCounterService.class);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(serviceIntent);
            } else {
                context.startService(serviceIntent);
            }
        } catch (Exception ignored) {
            // Android 12+ background restrictions may defer start until next app launch
        }
    }
}
