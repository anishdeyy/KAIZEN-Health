package com.kaizen.health;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import java.text.NumberFormat;
import java.util.Locale;

/**
 * 24/7 foreground health service listening to Android's hardware Sensor.TYPE_STEP_COUNTER
 * (sensor hub cumulative steps) and Sensor.TYPE_STEP_DETECTOR (instant live increments).
 */
public class StepCounterService extends Service implements SensorEventListener {

    public static final String ACTION_STEPS_UPDATED = "com.kaizen.health.STEPS_UPDATED";
    public static final String EXTRA_STEPS = "steps";
    public static final String EXTRA_DATE = "date";

    private static final String CHANNEL_ID = "kaizen_steps_channel";
    private static final int NOTIFICATION_ID = 46001;
    private static final int DAILY_GOAL = 10000;

    private SensorManager sensorManager;
    private Sensor stepCounterSensor;
    private Sensor stepDetectorSensor;
    private int lastNotifiedSteps = -1;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            stepCounterSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
            stepDetectorSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
            if (stepCounterSensor != null) {
                sensorManager.registerListener(this, stepCounterSensor, SensorManager.SENSOR_DELAY_NORMAL, 0);
            }
            if (stepDetectorSensor != null) {
                sensorManager.registerListener(this, stepDetectorSensor, SensorManager.SENSOR_DELAY_NORMAL, 0);
            }
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        int currentSteps = StepCounterStore.getTodaySteps(this);
        Notification notification = buildNotification(currentSteps);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            lastNotifiedSteps = currentSteps;
        } catch (Exception ignored) {
            stopSelf();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (sensorManager != null) {
            sensorManager.unregisterListener(this);
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event == null || event.values == null || event.values.length == 0) {
            return;
        }
        int steps;
        if (event.sensor.getType() == Sensor.TYPE_STEP_COUNTER) {
            steps = StepCounterStore.recordCumulativeSteps(this, event.values[0]);
        } else if (event.sensor.getType() == Sensor.TYPE_STEP_DETECTOR) {
            steps = StepCounterStore.recordDetectorStep(this);
        } else {
            return;
        }

        if (steps != lastNotifiedSteps) {
            lastNotifiedSteps = steps;
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.notify(NOTIFICATION_ID, buildNotification(steps));
            }
        }

        Intent broadcast = new Intent(ACTION_STEPS_UPDATED);
        broadcast.setPackage(getPackageName());
        broadcast.putExtra(EXTRA_STEPS, steps);
        broadcast.putExtra(EXTRA_DATE, StepCounterStore.getTodayLocalDate());
        sendBroadcast(broadcast);
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // Not needed
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "KAIZEN Step Counter",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Shows daily hardware step progress silently");
            channel.setShowBadge(false);
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification(int steps) {
        Intent openAppIntent = new Intent(this, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int pendingFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent pendingIntent = PendingIntent.getActivity(this, 0, openAppIntent, pendingFlags);

        String formattedSteps = NumberFormat.getIntegerInstance(Locale.US).format(Math.max(0, steps));
        String formattedGoal = NumberFormat.getIntegerInstance(Locale.US).format(DAILY_GOAL);
        String contentText = "KAIZEN \u00B7 " + formattedSteps + " / " + formattedGoal + " steps";

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Daily Step Tracker")
            .setContentText(contentText)
            .setSmallIcon(getApplicationInfo().icon)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }
}
