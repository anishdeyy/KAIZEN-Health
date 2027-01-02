package com.kaizen.health;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.text.NumberFormat;
import java.util.Locale;

/**
 * 24/7 foreground health + location service featuring:
 * 1) 4-layer anti-fake-step filtering (5-step rhythm buffer, vertical gravity-axis projection,
 *    gyroscope spin veto > 2.0 rad/s, and > 240 cycles/min shake zero-crossing veto).
 * 2) Dual Sensor.TYPE_STEP_DETECTOR (instant 1-by-1 increments) + Sensor.TYPE_STEP_COUNTER
 *    (closed-app/reboot cumulative reconciliation).
 * 3) Persistent Live Walk / Run GPS distance & elapsed timer running while screen is locked.
 */
public class StepCounterService extends Service implements SensorEventListener, LocationListener {

    public static final String ACTION_STEPS_UPDATED = "com.kaizen.health.STEPS_UPDATED";
    public static final String ACTION_START_WALK = "com.kaizen.health.START_WALK";
    public static final String ACTION_STOP_WALK = "com.kaizen.health.STOP_WALK";

    public static final String EXTRA_STEPS = "steps";
    public static final String EXTRA_DATE = "date";
    public static final String EXTRA_HEIGHT_CM = "height_cm";
    public static final String EXTRA_WALK_ACTIVE = "walk_active";
    public static final String EXTRA_WALK_STEPS = "walk_steps";
    public static final String EXTRA_WALK_DISTANCE_KM = "walk_distance_km";
    public static final String EXTRA_WALK_DURATION_SEC = "walk_duration_sec";
    public static final String EXTRA_WALK_PACE = "walk_pace";
    public static final String EXTRA_WALK_ROUTE = "walk_route";

    private static final String CHANNEL_ID = "kaizen_steps_channel";
    private static final int NOTIFICATION_ID = 46001;
    private static final int DAILY_GOAL = 10000;

    // Fast 3-Step Anti-Fake-Step constants
    private static final int RHYTHM_CONFIRM_STEPS = 3;
    private static final long MIN_CADENCE_MS = 250L;
    private static final long MAX_CADENCE_MS = 1400L;
    private static final long STILLNESS_RESET_MS = 2500L;
    private static final double MIN_VERTICAL_BOUNCE_MS2 = 0.42;
    private static final double GYRO_YAW_VETO_RAD_S = 1.8;
    private static final int SHAKE_ZERO_CROSSING_LIMIT = 8; // 4 Hz = 240 cycles/min

    private SensorManager sensorManager;
    private Sensor stepCounterSensor;
    private Sensor stepDetectorSensor;
    private Sensor linearAccelSensor;
    private Sensor gravitySensor;
    private Sensor gyroscopeSensor;

    private LocationManager locationManager;
    private boolean gpsActive = false;

    private final Handler walkTickHandler = new Handler(Looper.getMainLooper());
    private boolean walkTickScheduled = false;

    // Anti-fake-step runtime state
    private int pendingSteps = 0;
    private boolean rhythmConfirmed = false;
    private long lastCandidateStepMs = 0L;
    private boolean catchupDoneSinceBind = false;

    // Vertical gravity projection + shake detector state
    private double gxNorm = 0.0;
    private double gyNorm = 1.0;
    private double gzNorm = 0.0;
    private long lastVerticalBounceMs = 0L;
    private int prevVerticalSign = 0;
    private final long[] zeroCrossingTimes = new long[32];
    private int zeroCrossingIdx = 0;

    // Gyroscope & Shake vetoes
    private long yawHighSinceMs = 0L;
    private long spinVetoUntilMs = 0L;
    private long shakeVetoUntilMs = 0L;

    private String lastNotificationText = "";

    private final Runnable walkTicker = new Runnable() {
        @Override
        public void run() {
            if (!StepCounterStore.isWalkActive(StepCounterService.this)) {
                walkTickScheduled = false;
                return;
            }
            updateNotificationIfNeeded();
            broadcastState(StepCounterStore.getTodaySteps(StepCounterService.this));
            walkTickHandler.postDelayed(this, 1000L);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        registerSensors();
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
    }

    private void registerSensors() {
        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager == null) return;

        stepCounterSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        stepDetectorSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
        linearAccelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION);
        gravitySensor = sensorManager.getDefaultSensor(Sensor.TYPE_GRAVITY);
        gyroscopeSensor = sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE);

        if (stepCounterSensor != null) {
            sensorManager.registerListener(this, stepCounterSensor, SensorManager.SENSOR_DELAY_NORMAL, 0);
        }
        if (stepDetectorSensor != null) {
            sensorManager.registerListener(this, stepDetectorSensor, SensorManager.SENSOR_DELAY_FASTEST, 0);
        }
        if (linearAccelSensor != null) {
            sensorManager.registerListener(this, linearAccelSensor, SensorManager.SENSOR_DELAY_GAME);
        }
        if (gravitySensor != null) {
            sensorManager.registerListener(this, gravitySensor, SensorManager.SENSOR_DELAY_NORMAL);
        }
        if (gyroscopeSensor != null) {
            sensorManager.registerListener(this, gyroscopeSensor, SensorManager.SENSOR_DELAY_GAME);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_START_WALK.equals(action)) {
            double heightCm = intent.getDoubleExtra(EXTRA_HEIGHT_CM, 170.0);
            if (!StepCounterStore.isWalkActive(this)) {
                StepCounterStore.startWalk(this, heightCm);
            }
            startForegroundSafely();
            startGpsTrackingIfPermitted();
            ensureWalkTicker();
            broadcastState(StepCounterStore.getTodaySteps(this));
            return START_STICKY;
        }
        if (ACTION_STOP_WALK.equals(action)) {
            stopGpsTracking();
            stopWalkTicker();
            StepCounterStore.stopWalk(this);
            startForegroundSafely();
            updateNotificationIfNeeded();
            broadcastState(StepCounterStore.getTodaySteps(this));
            return START_STICKY;
        }

        startForegroundSafely();
        if (StepCounterStore.isWalkActive(this)) {
            startGpsTrackingIfPermitted();
            ensureWalkTicker();
        }
        updateNotificationIfNeeded();
        return START_STICKY;
    }

    private void startForegroundSafely() {
        Notification notification = buildNotification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                int fgsType = ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH;
                if (hasLocationPermission() && StepCounterStore.isWalkActive(this)) {
                    fgsType |= ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
                }
                startForeground(NOTIFICATION_ID, notification, fgsType);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception ignored) {
            stopSelf();
        }
    }

    private boolean hasLocationPermission() {
        return ContextCompat.checkSelfPermission(
            this,
            "android.permission.ACCESS_FINE_LOCATION"
        ) == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(
                this,
                "android.permission.ACCESS_COARSE_LOCATION"
            ) == PackageManager.PERMISSION_GRANTED;
    }

    private void startGpsTrackingIfPermitted() {
        if (gpsActive || locationManager == null || !hasLocationPermission()) {
            return;
        }
        try {
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(
                    LocationManager.GPS_PROVIDER,
                    2000L,
                    2.0f,
                    this,
                    Looper.getMainLooper()
                );
                gpsActive = true;
            }
        } catch (SecurityException | IllegalArgumentException ignored) {
            // Ignored cleanly
        }
    }

    private void stopGpsTracking() {
        if (!gpsActive || locationManager == null) {
            return;
        }
        try {
            locationManager.removeUpdates(this);
        } catch (Exception ignored) {
            // Ignored
        }
        gpsActive = false;
    }

    private void ensureWalkTicker() {
        if (walkTickScheduled) return;
        walkTickScheduled = true;
        walkTickHandler.postDelayed(walkTicker, 1000L);
    }

    private void stopWalkTicker() {
        walkTickScheduled = false;
        walkTickHandler.removeCallbacks(walkTicker);
    }

    @Override
    public void onDestroy() {
        stopWalkTicker();
        stopGpsTracking();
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

        int type = event.sensor.getType();
        long now = System.currentTimeMillis();

        if (type == Sensor.TYPE_GRAVITY && event.values.length >= 3) {
            double gx = event.values[0];
            double gy = event.values[1];
            double gz = event.values[2];
            double mag = Math.sqrt(gx * gx + gy * gy + gz * gz);
            if (mag > 1.0) {
                gxNorm = gx / mag;
                gyNorm = gy / mag;
                gzNorm = gz / mag;
            }
            return;
        }

        if (type == Sensor.TYPE_GYROSCOPE && event.values.length >= 3) {
            double rx = event.values[0];
            double ry = event.values[1];
            double rz = event.values[2];
            double yawRate = Math.abs(rx * gxNorm + ry * gyNorm + rz * gzNorm);
            double omega = Math.sqrt(rx * rx + ry * ry + rz * rz);
            if (yawRate > GYRO_YAW_VETO_RAD_S || omega > 2.4) {
                if (yawHighSinceMs == 0L) {
                    yawHighSinceMs = now;
                } else if ((now - yawHighSinceMs) >= 180L) {
                    spinVetoUntilMs = now + 900L;
                    resetRhythmBuffer();
                }
            } else {
                yawHighSinceMs = 0L;
            }
            return;
        }

        if (type == Sensor.TYPE_LINEAR_ACCELERATION && event.values.length >= 3) {
            double ax = event.values[0];
            double ay = event.values[1];
            double az = event.values[2];
            // Layer (b): vertical gravity-axis projection suppresses horizontal chair waves
            double verticalAccel = ax * gxNorm + ay * gyNorm + az * gzNorm;
            double absVert = Math.abs(verticalAccel);
            if (absVert >= MIN_VERTICAL_BOUNCE_MS2) {
                lastVerticalBounceMs = now;
            }

            // Layer (d): high-frequency shake veto (> 240 cycles/min = >= 8 zero-crossings / sec)
            if (absVert >= 0.6) {
                int sign = verticalAccel >= 0.0 ? 1 : -1;
                if (prevVerticalSign != 0 && sign != prevVerticalSign) {
                    zeroCrossingTimes[zeroCrossingIdx % zeroCrossingTimes.length] = now;
                    zeroCrossingIdx++;
                    int recentCrossings = countRecentZeroCrossings(now - 1000L);
                    if (recentCrossings >= SHAKE_ZERO_CROSSING_LIMIT) {
                        shakeVetoUntilMs = now + 1200L;
                        resetRhythmBuffer();
                    }
                }
                prevVerticalSign = sign;
            }
            return;
        }

        if (type == Sensor.TYPE_STEP_DETECTOR) {
            handleStepCandidate(now);
            return;
        }

        if (type == Sensor.TYPE_STEP_COUNTER) {
            // Reconcile sensor hub cumulative count for closed-app/reboot catch-up
            boolean applyCatchup = !catchupDoneSinceBind || stepDetectorSensor == null;
            catchupDoneSinceBind = true;
            int updatedSteps = StepCounterStore.syncCumulativeSensorCheckpoint(
                this,
                event.values[0],
                applyCatchup
            );
            updateNotificationIfNeeded();
            broadcastState(updatedSteps);
        }
    }

    private int countRecentZeroCrossings(long windowStartMs) {
        int count = 0;
        for (long ts : zeroCrossingTimes) {
            if (ts >= windowStartMs) {
                count++;
            }
        }
        return count;
    }

    private void resetRhythmBuffer() {
        pendingSteps = 0;
        rhythmConfirmed = false;
        lastCandidateStepMs = 0L;
    }

    private void handleStepCandidate(long now) {
        // Veto spin, high-frequency hand shaking, or purely horizontal movement
        boolean hasVerticalSignal =
            linearAccelSensor == null || (now - lastVerticalBounceMs) <= 1600L;
        if (now < spinVetoUntilMs || now < shakeVetoUntilMs || !hasVerticalSignal) {
            resetRhythmBuffer();
            return;
        }

        // Fast 3-step rhythm-proof gate (0.25s to 1.4s cadence; >2.5s stillness resets gate)
        long dt = lastCandidateStepMs == 0L ? 0L : (now - lastCandidateStepMs);
        if (lastCandidateStepMs == 0L || dt > STILLNESS_RESET_MS) {
            pendingSteps = 1;
            rhythmConfirmed = false;
            lastCandidateStepMs = now;
            return;
        }

        if (dt < MIN_CADENCE_MS) {
            if (!rhythmConfirmed) {
                resetRhythmBuffer();
            }
            return;
        }

        if (!rhythmConfirmed && dt > MAX_CADENCE_MS) {
            pendingSteps = 1;
            lastCandidateStepMs = now;
            return;
        }

        lastCandidateStepMs = now;
        int commitDelta = 0;
        if (!rhythmConfirmed) {
            pendingSteps++;
            if (pendingSteps >= RHYTHM_CONFIRM_STEPS) {
                rhythmConfirmed = true;
                commitDelta = pendingSteps;
                pendingSteps = 0;
            }
        } else {
            // Within <= 2.5s after confirmed walk: stream 1-by-1 with zero lag
            commitDelta = 1;
        }

        if (commitDelta > 0) {
            int newTotal = StepCounterStore.addVerifiedSteps(this, commitDelta);
            updateNotificationIfNeeded();
            broadcastState(newTotal);
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // Not needed
    }

    @Override
    public void onLocationChanged(Location location) {
        if (location == null) return;
        StepCounterStore.appendWalkLocation(
            this,
            location.getLatitude(),
            location.getLongitude(),
            location.hasAccuracy() ? location.getAccuracy() : 999f,
            location.hasSpeed(),
            location.hasSpeed() ? location.getSpeed() : 0f,
            location.getTime()
        );
        updateNotificationIfNeeded();
        broadcastState(StepCounterStore.getTodaySteps(this));
    }

    @Override
    public void onStatusChanged(String provider, int status, Bundle extras) {}

    @Override
    public void onProviderEnabled(String provider) {}

    @Override
    public void onProviderDisabled(String provider) {}

    private void broadcastState(int todaySteps) {
        StepCounterStore.WalkSnapshot walk = StepCounterStore.getWalkSnapshot(this);
        Intent broadcast = new Intent(ACTION_STEPS_UPDATED);
        broadcast.setPackage(getPackageName());
        broadcast.putExtra(EXTRA_STEPS, todaySteps);
        broadcast.putExtra(EXTRA_DATE, StepCounterStore.getTodayLocalDate());
        broadcast.putExtra(EXTRA_WALK_ACTIVE, walk.active);
        broadcast.putExtra(EXTRA_WALK_STEPS, walk.steps);
        broadcast.putExtra(EXTRA_WALK_DISTANCE_KM, walk.distanceKm);
        broadcast.putExtra(EXTRA_WALK_DURATION_SEC, walk.durationSec);
        broadcast.putExtra(EXTRA_WALK_PACE, walk.paceStr);
        broadcast.putExtra(EXTRA_WALK_ROUTE, walk.routePoints);
        sendBroadcast(broadcast);
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "KAIZEN Step Counter",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Shows daily step progress and active live walks");
            channel.setShowBadge(false);
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private String formatNotificationBody() {
        StepCounterStore.WalkSnapshot walk = StepCounterStore.getWalkSnapshot(this);
        if (walk.active) {
            String walkStepsFormatted = NumberFormat.getIntegerInstance(Locale.US).format(Math.max(0, walk.steps));
            return String.format(
                Locale.US,
                "KAIZEN Live Walk \u00B7 %s steps \u00B7 %.2f km",
                walkStepsFormatted,
                walk.distanceKm
            );
        }
        int dailySteps = StepCounterStore.getTodaySteps(this);
        String formattedSteps = NumberFormat.getIntegerInstance(Locale.US).format(Math.max(0, dailySteps));
        String formattedGoal = NumberFormat.getIntegerInstance(Locale.US).format(DAILY_GOAL);
        return "KAIZEN \u00B7 " + formattedSteps + " / " + formattedGoal + " steps";
    }

    private void updateNotificationIfNeeded() {
        String body = formatNotificationBody();
        if (body.equals(lastNotificationText)) {
            return;
        }
        lastNotificationText = body;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.notify(NOTIFICATION_ID, buildNotification());
        }
    }

    private Notification buildNotification() {
        Intent openAppIntent = new Intent(this, MainActivity.class);
        openAppIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int pendingFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent pendingIntent = PendingIntent.getActivity(this, 0, openAppIntent, pendingFlags);

        StepCounterStore.WalkSnapshot walk = StepCounterStore.getWalkSnapshot(this);
        String title = walk.active ? "Live Walk Active" : "Daily Step Tracker";
        String body = formatNotificationBody();
        lastNotificationText = body;

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(body)
            .setSmallIcon(getApplicationInfo().icon)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }
}
