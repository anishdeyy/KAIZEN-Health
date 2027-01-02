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
 * 24/7 foreground health + location service with ZERO double-counting:
 * - On modern Android phones with Sensor.TYPE_STEP_COUNTER or Sensor.TYPE_STEP_DETECTOR:
 *     * Custom accelerometer peak counting is COMPLETELY DISABLED.
 *     * Sensor.TYPE_STEP_COUNTER delta is the single authoritative step count.
 *     * Sensor.TYPE_STEP_DETECTOR (maxReportLatencyUs = 0) provides instant UI ticks
 *       that are strictly reconciled & reset whenever TYPE_STEP_COUNTER delivers its batch.
 *     * Sensor.TYPE_GYROSCOPE (>1.8 rad/s yaw) suppresses in-place spinning ticks.
 * - On legacy phones lacking both hardware step sensors, falls back to the adaptive
 *   vertical linear acceleration detector with 3-step rhythm gate & spin/shake vetoes.
 */
public class StepCounterService extends Service implements SensorEventListener, LocationListener {

    public static final String ACTION_STEPS_UPDATED = "com.kaizen.health.STEPS_UPDATED";
    public static final String ACTION_START_WALK = "com.kaizen.health.START_WALK";
    public static final String ACTION_PAUSE_WALK = "com.kaizen.health.PAUSE_WALK";
    public static final String ACTION_RESUME_WALK = "com.kaizen.health.RESUME_WALK";
    public static final String ACTION_STOP_WALK = "com.kaizen.health.STOP_WALK";
    public static final String ACTION_STOP_AND_SAVE = "com.kaizen.health.STOP_AND_SAVE";
    public static final String ACTION_SET_GPS_ENABLED = "com.kaizen.health.SET_GPS_ENABLED";

    public static final String EXTRA_STEPS = "steps";
    public static final String EXTRA_DATE = "date";
    public static final String EXTRA_HEIGHT_CM = "height_cm";
    public static final String EXTRA_GPS_ENABLED = "gps_enabled";
    public static final String EXTRA_WALK_ACTIVE = "walk_active";
    public static final String EXTRA_WALK_PAUSED = "walk_paused";
    public static final String EXTRA_WALK_STEPS = "walk_steps";
    public static final String EXTRA_WALK_GPS_ENABLED = "walk_gps_enabled";
    public static final String EXTRA_WALK_GPS_LOCKED = "walk_gps_locked";
    public static final String EXTRA_WALK_DISTANCE_KM = "walk_distance_km";
    public static final String EXTRA_WALK_DURATION_SEC = "walk_duration_sec";
    public static final String EXTRA_WALK_PACE = "walk_pace";
    public static final String EXTRA_WALK_ROUTE = "walk_route";
    public static final String EXTRA_STOPPED_FROM_NOTIF = "stopped_from_notification";

    private static final String CHANNEL_ID = "kaizen_live_walk_v2";
    private static final int NOTIFICATION_ID = 46001;
    private static final int DAILY_GOAL = 10000;

    // Legacy fallback & gyroscope spin veto constants
    private static final int RHYTHM_CONFIRM_STEPS = 3;
    private static final long MIN_CADENCE_MS = 250L;
    private static final long MAX_CADENCE_MS = 1600L;
    private static final long STILLNESS_RESET_MS = 2500L;
    private static final double ADAPTIVE_FLOOR_MS2 = 0.45;
    private static final double GYRO_YAW_VETO_RAD_S = 1.8;
    private static final int SHAKE_ZERO_CROSSING_LIMIT = 8; // 4 Hz = 240 cycles/min

    private SensorManager sensorManager;
    private Sensor stepCounterSensor;
    private Sensor stepDetectorSensor;
    private Sensor linearAccelSensor;
    private Sensor gravitySensor;
    private Sensor gyroscopeSensor;
    private boolean hasHardwareStepSensor = false;

    private LocationManager locationManager;
    private boolean gpsActive = false;

    private final Handler walkTickHandler = new Handler(Looper.getMainLooper());
    private boolean walkTickScheduled = false;

    // Legacy fallback state (used ONLY when hardware step sensors are missing)
    private int legacyPendingSteps = 0;
    private boolean legacyRhythmConfirmed = false;
    private long lastCandidateStepMs = 0L;
    private double smoothedVertAccel = 0.0;
    private double rollingNoiseBaseline = 0.08;
    private long rollingWindowStartMs = 0L;
    private double rollingWindowQuietSum = 0.0;
    private int rollingWindowQuietCount = 0;
    private boolean vertArmed = true;
    private int prevVerticalSign = 0;
    private final long[] zeroCrossingTimes = new long[32];
    private int zeroCrossingIdx = 0;
    private long shakeVetoUntilMs = 0L;

    // Gravity & Gyroscope yaw veto (active on both hardware & fallback paths)
    private double gxNorm = 0.0;
    private double gyNorm = 1.0;
    private double gzNorm = 0.0;
    private long yawHighSinceMs = 0L;
    private long spinVetoUntilMs = 0L;
    private long lastDetectorTickMs = 0L;

    private String lastNotificationSignature = "";

    private final Runnable walkTicker = new Runnable() {
        @Override
        public void run() {
            if (!StepCounterStore.isWalkActive(StepCounterService.this)) {
                walkTickScheduled = false;
                return;
            }
            updateNotificationIfNeeded();
            broadcastState(StepCounterStore.getTodaySteps(StepCounterService.this), false);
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
        hasHardwareStepSensor = (stepCounterSensor != null || stepDetectorSensor != null);

        gravitySensor = sensorManager.getDefaultSensor(Sensor.TYPE_GRAVITY);
        gyroscopeSensor = sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE);

        if (hasHardwareStepSensor) {
            // Modern Android: use ONLY hardware step sensors + gyroscope yaw spin veto.
            // Custom accelerometer step adder is COMPLETELY DISABLED to prevent double-counting.
            if (stepCounterSensor != null) {
                sensorManager.registerListener(this, stepCounterSensor, SensorManager.SENSOR_DELAY_NORMAL, 0);
            }
            if (stepDetectorSensor != null) {
                sensorManager.registerListener(this, stepDetectorSensor, SensorManager.SENSOR_DELAY_FASTEST, 0);
            }
            if (gravitySensor != null) {
                sensorManager.registerListener(this, gravitySensor, SensorManager.SENSOR_DELAY_NORMAL);
            }
            if (gyroscopeSensor != null) {
                sensorManager.registerListener(this, gyroscopeSensor, SensorManager.SENSOR_DELAY_GAME);
            }
        } else {
            // Legacy devices without hardware step chip: enable adaptive accelerometer fallback
            linearAccelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION);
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
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;

        if (ACTION_START_WALK.equals(action)) {
            double heightCm = intent.getDoubleExtra(EXTRA_HEIGHT_CM, 170.0);
            boolean gpsEnabled = intent.getBooleanExtra(EXTRA_GPS_ENABLED, hasLocationPermission());
            if (!StepCounterStore.isWalkActive(this)) {
                StepCounterStore.startWalk(this, heightCm, gpsEnabled);
            }
            StepCounterStore.setTrackingEnabled(this, true);
            startForegroundSafely();
            if (gpsEnabled) {
                startGpsTrackingIfPermitted();
            }
            ensureWalkTicker();
            updateNotificationIfNeeded();
            broadcastState(StepCounterStore.getTodaySteps(this), false);
            return START_STICKY;
        }

        if (ACTION_SET_GPS_ENABLED.equals(action)) {
            boolean enabled = intent.getBooleanExtra(EXTRA_GPS_ENABLED, true);
            StepCounterStore.setWalkGpsEnabled(this, enabled);
            if (enabled && StepCounterStore.isWalkActive(this) && !StepCounterStore.isWalkPaused(this)) {
                startForegroundSafely();
                startGpsTrackingIfPermitted();
            } else {
                stopGpsTracking();
            }
            updateNotificationIfNeeded();
            broadcastState(StepCounterStore.getTodaySteps(this), false);
            return START_STICKY;
        }

        if (ACTION_PAUSE_WALK.equals(action)) {
            StepCounterStore.pauseWalk(this);
            stopGpsTracking();
            startForegroundSafely();
            updateNotificationIfNeeded();
            broadcastState(StepCounterStore.getTodaySteps(this), false);
            return START_STICKY;
        }

        if (ACTION_RESUME_WALK.equals(action)) {
            StepCounterStore.resumeWalk(this);
            startForegroundSafely();
            if (StepCounterStore.isWalkGpsEnabled(this)) {
                startGpsTrackingIfPermitted();
            }
            ensureWalkTicker();
            updateNotificationIfNeeded();
            broadcastState(StepCounterStore.getTodaySteps(this), false);
            return START_STICKY;
        }

        if (ACTION_STOP_AND_SAVE.equals(action)) {
            stopWalkTicker();
            stopGpsTracking();
            StepCounterStore.stopWalk(this, true);
            broadcastState(StepCounterStore.getTodaySteps(this), true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
            stopSelf();
            return START_NOT_STICKY;
        }

        if (ACTION_STOP_WALK.equals(action)) {
            stopWalkTicker();
            stopGpsTracking();
            StepCounterStore.stopWalk(this, false);
            startForegroundSafely();
            updateNotificationIfNeeded();
            broadcastState(StepCounterStore.getTodaySteps(this), false);
            return START_STICKY;
        }

        startForegroundSafely();
        if (StepCounterStore.isWalkActive(this)) {
            if (!StepCounterStore.isWalkPaused(this) && StepCounterStore.isWalkGpsEnabled(this)) {
                startGpsTrackingIfPermitted();
            }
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
                if (
                    hasLocationPermission()
                        && StepCounterStore.isWalkActive(this)
                        && StepCounterStore.isWalkGpsEnabled(this)
                ) {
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
        if (
            gpsActive
                || locationManager == null
                || !hasLocationPermission()
                || StepCounterStore.isWalkPaused(this)
                || !StepCounterStore.isWalkGpsEnabled(this)
        ) {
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
                    resetLegacyRhythm();
                }
            } else {
                yawHighSinceMs = 0L;
            }
            return;
        }

        if (type == Sensor.TYPE_STEP_COUNTER) {
            // Single authoritative source of truth for daily + Live Walk step counts
            int reconciled = StepCounterStore.recordAuthoritativeHardwareCounter(
                this,
                event.values[0]
            );
            updateNotificationIfNeeded();
            broadcastState(reconciled, false);
            return;
        }

        if (type == Sensor.TYPE_STEP_DETECTOR) {
            if (now < spinVetoUntilMs) {
                return;
            }
            if (lastDetectorTickMs > 0L && (now - lastDetectorTickMs) > MIN_CADENCE_MS) {
                StepCounterStore.recordRecentCadenceSpm(this, 60000.0 / (now - lastDetectorTickMs));
            }
            lastDetectorTickMs = now;

            // If device ONLY has STEP_DETECTOR without STEP_COUNTER, increment directly;
            // otherwise hold as bounded optimistic live tick clamped/reset by TYPE_STEP_COUNTER.
            int total = stepCounterSensor != null
                ? StepCounterStore.recordOptimisticDetectorTick(this)
                : StepCounterStore.addLegacyFallbackSteps(this, 1);
            updateNotificationIfNeeded();
            broadcastState(total, false);
            return;
        }

        // Legacy fallback ONLY (skipped completely whenever hasHardwareStepSensor == true)
        if (!hasHardwareStepSensor && type == Sensor.TYPE_LINEAR_ACCELERATION && event.values.length >= 3) {
            processLegacyLinearAccel(event.values[0], event.values[1], event.values[2], now);
        }
    }

    private void processLegacyLinearAccel(double ax, double ay, double az, long now) {
        double verticalAccel = ax * gxNorm + ay * gyNorm + az * gzNorm;
        double absVert = Math.abs(verticalAccel);
        smoothedVertAccel = smoothedVertAccel * 0.55 + absVert * 0.45;

        if (rollingWindowStartMs == 0L) {
            rollingWindowStartMs = now;
        }
        if (smoothedVertAccel < 0.72) {
            rollingWindowQuietSum += smoothedVertAccel;
            rollingWindowQuietCount++;
        }
        if ((now - rollingWindowStartMs) >= 1500L) {
            if (rollingWindowQuietCount > 0) {
                rollingNoiseBaseline = rollingWindowQuietSum / rollingWindowQuietCount;
            }
            rollingWindowStartMs = now;
            rollingWindowQuietSum = 0.0;
            rollingWindowQuietCount = 0;
        }

        if (absVert >= 0.58) {
            int sign = verticalAccel >= 0.0 ? 1 : -1;
            if (prevVerticalSign != 0 && sign != prevVerticalSign) {
                zeroCrossingTimes[zeroCrossingIdx % zeroCrossingTimes.length] = now;
                zeroCrossingIdx++;
                if (countRecentZeroCrossings(now - 1000L) >= SHAKE_ZERO_CROSSING_LIMIT) {
                    shakeVetoUntilMs = now + 1200L;
                    resetLegacyRhythm();
                }
            }
            prevVerticalSign = sign;
        }

        if (now < spinVetoUntilMs || now < shakeVetoUntilMs) {
            vertArmed = true;
            return;
        }

        double adaptiveThreshold = Math.max(
            ADAPTIVE_FLOOR_MS2,
            Math.min(0.85, rollingNoiseBaseline * 2.0 + 0.28)
        );
        double resetLevel = adaptiveThreshold * 0.55;

        if (!vertArmed) {
            if (smoothedVertAccel <= resetLevel) {
                vertArmed = true;
            }
            return;
        }

        if (smoothedVertAccel < adaptiveThreshold) {
            return;
        }
        vertArmed = false;

        long dt = lastCandidateStepMs == 0L ? 0L : (now - lastCandidateStepMs);
        if (lastCandidateStepMs == 0L || dt > STILLNESS_RESET_MS) {
            legacyPendingSteps = 1;
            legacyRhythmConfirmed = false;
            lastCandidateStepMs = now;
            return;
        }
        if (dt < MIN_CADENCE_MS) {
            if (!legacyRhythmConfirmed) resetLegacyRhythm();
            return;
        }
        if (!legacyRhythmConfirmed && dt > MAX_CADENCE_MS) {
            legacyPendingSteps = 1;
            lastCandidateStepMs = now;
            return;
        }

        lastCandidateStepMs = now;
        if (dt > 0L) {
            StepCounterStore.recordRecentCadenceSpm(this, 60000.0 / dt);
        }

        int commitDelta = 0;
        if (!legacyRhythmConfirmed) {
            legacyPendingSteps++;
            if (legacyPendingSteps >= RHYTHM_CONFIRM_STEPS) {
                legacyRhythmConfirmed = true;
                commitDelta = legacyPendingSteps;
                legacyPendingSteps = 0;
            }
        } else {
            commitDelta = 1;
        }

        if (commitDelta > 0) {
            int newTotal = StepCounterStore.addLegacyFallbackSteps(this, commitDelta);
            updateNotificationIfNeeded();
            broadcastState(newTotal, false);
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

    private void resetLegacyRhythm() {
        legacyPendingSteps = 0;
        legacyRhythmConfirmed = false;
        lastCandidateStepMs = 0L;
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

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
        broadcastState(StepCounterStore.getTodaySteps(this), false);
    }

    @Override
    public void onStatusChanged(String provider, int status, Bundle extras) {}

    @Override
    public void onProviderEnabled(String provider) {}

    @Override
    public void onProviderDisabled(String provider) {}

    private void broadcastState(int todaySteps, boolean stoppedFromNotification) {
        StepCounterStore.WalkSnapshot walk = StepCounterStore.getWalkSnapshot(this);
        Intent broadcast = new Intent(ACTION_STEPS_UPDATED);
        broadcast.setPackage(getPackageName());
        broadcast.putExtra(EXTRA_STEPS, todaySteps);
        broadcast.putExtra(EXTRA_DATE, StepCounterStore.getTodayLocalDate());
        broadcast.putExtra(EXTRA_WALK_ACTIVE, walk.active);
        broadcast.putExtra(EXTRA_WALK_PAUSED, walk.paused);
        broadcast.putExtra(EXTRA_WALK_STEPS, walk.steps);
        broadcast.putExtra(EXTRA_WALK_GPS_ENABLED, walk.gpsEnabled);
        broadcast.putExtra(EXTRA_WALK_GPS_LOCKED, walk.gpsLocked);
        broadcast.putExtra(EXTRA_WALK_DISTANCE_KM, walk.distanceKm);
        broadcast.putExtra(EXTRA_WALK_DURATION_SEC, walk.durationSec);
        broadcast.putExtra(EXTRA_WALK_PACE, walk.paceStr);
        broadcast.putExtra(EXTRA_WALK_ROUTE, walk.routePoints);
        broadcast.putExtra(EXTRA_STOPPED_FROM_NOTIF, stoppedFromNotification);
        sendBroadcast(broadcast);
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "KAIZEN Live Walk & Steps",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            channel.setDescription("Lock-screen controls and silent daily step progress");
            channel.setShowBadge(false);
            channel.setSound(null, null);
            channel.enableVibration(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private String formatDuration(int totalSec) {
        int safe = Math.max(0, totalSec);
        int hrs = safe / 3600;
        int mins = (safe % 3600) / 60;
        int secs = safe % 60;
        if (hrs > 0) {
            return String.format(Locale.US, "%d:%02d:%02d", hrs, mins, secs);
        }
        return String.format(Locale.US, "%02d:%02d", mins, secs);
    }

    private String buildNotificationSignature(StepCounterStore.WalkSnapshot walk, int dailySteps) {
        if (walk.active) {
            String walkStepsFmt = NumberFormat.getIntegerInstance(Locale.US).format(Math.max(0, walk.steps));
            String distFmt = String.format(Locale.US, "%.2f km", walk.distanceKm);
            return (walk.paused ? "PAUSED|" : "WALK|")
                + formatDuration(walk.durationSec)
                + " \u00B7 "
                + walkStepsFmt
                + " steps \u00B7 "
                + distFmt;
        }
        String formattedSteps = NumberFormat.getIntegerInstance(Locale.US).format(Math.max(0, dailySteps));
        String formattedGoal = NumberFormat.getIntegerInstance(Locale.US).format(DAILY_GOAL);
        return "DAILY|KAIZEN \u00B7 " + formattedSteps + " / " + formattedGoal + " steps";
    }

    private void updateNotificationIfNeeded() {
        StepCounterStore.WalkSnapshot walk = StepCounterStore.getWalkSnapshot(this);
        int dailySteps = StepCounterStore.getTodaySteps(this);
        String sig = buildNotificationSignature(walk, dailySteps);
        if (sig.equals(lastNotificationSignature)) {
            return;
        }
        lastNotificationSignature = sig;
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
        PendingIntent contentPending = PendingIntent.getActivity(this, 0, openAppIntent, pendingFlags);

        StepCounterStore.WalkSnapshot walk = StepCounterStore.getWalkSnapshot(this);
        int dailySteps = StepCounterStore.getTodaySteps(this);
        String sig = buildNotificationSignature(walk, dailySteps);
        lastNotificationSignature = sig;

        String title = walk.active
            ? (walk.paused ? "KAIZEN \u00B7 Live Walk (Paused)" : "KAIZEN \u00B7 Live Walk")
            : "Daily Step Tracker";
        String body = sig.substring(sig.indexOf('|') + 1);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(body)
            .setSmallIcon(getApplicationInfo().icon)
            .setContentIntent(contentPending)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT);

        if (walk.active) {
            Intent togglePauseIntent = new Intent(this, StepCounterService.class);
            togglePauseIntent.setAction(walk.paused ? ACTION_RESUME_WALK : ACTION_PAUSE_WALK);
            PendingIntent togglePausePending = PendingIntent.getService(
                this,
                1,
                togglePauseIntent,
                pendingFlags
            );

            Intent stopAndSaveIntent = new Intent(this, StepCounterService.class);
            stopAndSaveIntent.setAction(ACTION_STOP_AND_SAVE);
            PendingIntent stopAndSavePending = PendingIntent.getService(
                this,
                2,
                stopAndSaveIntent,
                pendingFlags
            );

            builder.addAction(
                0,
                walk.paused ? "Resume" : "Pause",
                togglePausePending
            );
            builder.addAction(
                0,
                "Stop & Save",
                stopAndSavePending
            );
        }

        return builder.build();
    }
}
