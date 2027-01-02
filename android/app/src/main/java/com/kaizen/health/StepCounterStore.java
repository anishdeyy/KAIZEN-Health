package com.kaizen.health;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Persists daily midnight step baselines and active Live Walk / Run telemetry
 * in SharedPreferences so locking the screen or closing/reopening KAIZEN never
 * loses daily progress or resets an ongoing walk.
 */
public final class StepCounterStore {

    private static final String PREFS_NAME = "kaizen_step_counter_prefs";
    private static final String KEY_DATE = "baseline_date";
    private static final String KEY_BASELINE = "baseline_cumulative";
    private static final String KEY_LAST_SENSOR = "last_sensor_cumulative";
    private static final String KEY_CARRYOVER = "carryover_steps";
    private static final String KEY_TODAY_STEPS = "today_steps";
    private static final String KEY_TRACKING_ENABLED = "tracking_enabled";

    // Persistent Live Walk / Run session keys
    private static final String KEY_WALK_ACTIVE = "walk_active";
    private static final String KEY_WALK_START_MS = "walk_start_ms";
    private static final String KEY_WALK_STEPS = "walk_steps";
    private static final String KEY_WALK_GPS_KM = "walk_gps_distance_km";
    private static final String KEY_WALK_LAST_LAT = "walk_last_lat";
    private static final String KEY_WALK_LAST_LNG = "walk_last_lng";
    private static final String KEY_WALK_HAS_FIX = "walk_has_last_fix";
    private static final String KEY_WALK_LAST_LOC_MS = "walk_last_loc_ms";
    private static final String KEY_WALK_HEIGHT_CM = "walk_height_cm";
    private static final String KEY_WALK_ROUTE = "walk_route_points";

    private static final int MAX_ROUTE_POINTS = 300;

    public static final class WalkSnapshot {
        public final boolean active;
        public final long startedAtMs;
        public final int durationSec;
        public final int steps;
        public final double gpsDistanceKm;
        public final double distanceKm;
        public final String paceStr;
        public final String routePoints;

        public WalkSnapshot(
            boolean active,
            long startedAtMs,
            int durationSec,
            int steps,
            double gpsDistanceKm,
            double distanceKm,
            String paceStr,
            String routePoints
        ) {
            this.active = active;
            this.startedAtMs = startedAtMs;
            this.durationSec = durationSec;
            this.steps = steps;
            this.gpsDistanceKm = gpsDistanceKm;
            this.distanceKm = distanceKm;
            this.paceStr = paceStr;
            this.routePoints = routePoints;
        }
    }

    private StepCounterStore() {}

    public static String getTodayLocalDate() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    private static SharedPreferences getPrefs(Context context) {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static synchronized boolean isTrackingEnabled(Context context) {
        return getPrefs(context).getBoolean(KEY_TRACKING_ENABLED, false);
    }

    public static synchronized void setTrackingEnabled(Context context, boolean enabled) {
        getPrefs(context).edit().putBoolean(KEY_TRACKING_ENABLED, enabled).apply();
    }

    public static synchronized int getTodaySteps(Context context) {
        SharedPreferences prefs = getPrefs(context);
        String today = getTodayLocalDate();
        String savedDate = prefs.getString(KEY_DATE, "");
        if (!today.equals(savedDate)) {
            return 0;
        }
        return Math.max(0, prefs.getInt(KEY_TODAY_STEPS, 0));
    }

    /**
     * Adds verified steps that already passed the 4-layer anti-fake-step filter.
     * Also advances active Live Walk step count when a walk is in progress.
     */
    public static synchronized int addVerifiedSteps(Context context, int delta) {
        if (delta <= 0) {
            return getTodaySteps(context);
        }
        SharedPreferences prefs = getPrefs(context);
        String today = getTodayLocalDate();
        String savedDate = prefs.getString(KEY_DATE, "");

        int base = today.equals(savedDate) ? Math.max(0, prefs.getInt(KEY_TODAY_STEPS, 0)) : 0;
        int nextTotal = base + delta;

        SharedPreferences.Editor ed = prefs.edit()
            .putString(KEY_DATE, today)
            .putInt(KEY_TODAY_STEPS, nextTotal);

        if (prefs.getBoolean(KEY_WALK_ACTIVE, false)) {
            int prevWalk = Math.max(0, prefs.getInt(KEY_WALK_STEPS, 0));
            ed.putInt(KEY_WALK_STEPS, prevWalk + delta);
        }
        ed.apply();
        return nextTotal;
    }

    /**
     * Updates cumulative Sensor.TYPE_STEP_COUNTER checkpoint and optionally catches up
     * missed steps recorded in the hardware sensor hub while the app/service was stopped
     * or the device rebooted. Returns newly discovered background delta (>= 0).
     */
    public static synchronized int syncCumulativeSensorCheckpoint(
        Context context,
        float sensorTotal,
        boolean applyBackgroundDelta
    ) {
        SharedPreferences prefs = getPrefs(context);
        String today = getTodayLocalDate();
        String savedDate = prefs.getString(KEY_DATE, "");
        float baseline = prefs.getFloat(KEY_BASELINE, -1f);
        float lastSensor = prefs.getFloat(KEY_LAST_SENSOR, -1f);
        int todaySteps = today.equals(savedDate) ? Math.max(0, prefs.getInt(KEY_TODAY_STEPS, 0)) : 0;
        int addedDelta = 0;

        if (!today.equals(savedDate)) {
            baseline = sensorTotal;
            todaySteps = 0;
        } else if (baseline < 0f || lastSensor < 0f) {
            baseline = sensorTotal;
        } else if (sensorTotal + 5f < lastSensor) {
            // Reboot reset cumulative sensor since boot
            baseline = sensorTotal;
            if (applyBackgroundDelta && sensorTotal >= 5f) {
                addedDelta = Math.round(sensorTotal);
                todaySteps += addedDelta;
            }
        } else if (applyBackgroundDelta && sensorTotal > lastSensor) {
            int delta = Math.round(sensorTotal - lastSensor);
            if (delta >= 5 && delta <= 25000) {
                addedDelta = delta;
                todaySteps += delta;
            }
        }

        SharedPreferences.Editor ed = prefs.edit()
            .putString(KEY_DATE, today)
            .putFloat(KEY_BASELINE, baseline)
            .putFloat(KEY_LAST_SENSOR, sensorTotal)
            .putInt(KEY_TODAY_STEPS, todaySteps);

        if (addedDelta > 0 && prefs.getBoolean(KEY_WALK_ACTIVE, false)) {
            int prevWalk = Math.max(0, prefs.getInt(KEY_WALK_STEPS, 0));
            ed.putInt(KEY_WALK_STEPS, prevWalk + addedDelta);
        }
        ed.apply();
        return todaySteps;
    }

    public static synchronized boolean isWalkActive(Context context) {
        return getPrefs(context).getBoolean(KEY_WALK_ACTIVE, false);
    }

    public static synchronized WalkSnapshot startWalk(Context context, double heightCm) {
        double safeHeight = (heightCm >= 100.0 && heightCm <= 250.0) ? heightCm : 170.0;
        long now = System.currentTimeMillis();
        getPrefs(context).edit()
            .putBoolean(KEY_WALK_ACTIVE, true)
            .putLong(KEY_WALK_START_MS, now)
            .putInt(KEY_WALK_STEPS, 0)
            .putFloat(KEY_WALK_GPS_KM, 0f)
            .putFloat(KEY_WALK_HEIGHT_CM, (float) safeHeight)
            .putBoolean(KEY_WALK_HAS_FIX, false)
            .putLong(KEY_WALK_LAST_LOC_MS, 0L)
            .putString(KEY_WALK_ROUTE, "")
            .apply();
        return getWalkSnapshot(context);
    }

    public static synchronized WalkSnapshot stopWalk(Context context) {
        WalkSnapshot finalSnap = getWalkSnapshot(context);
        getPrefs(context).edit()
            .putBoolean(KEY_WALK_ACTIVE, false)
            .apply();
        return new WalkSnapshot(
            false,
            finalSnap.startedAtMs,
            finalSnap.durationSec,
            finalSnap.steps,
            finalSnap.gpsDistanceKm,
            finalSnap.distanceKm,
            finalSnap.paceStr,
            finalSnap.routePoints
        );
    }

    public static synchronized void appendWalkLocation(
        Context context,
        double lat,
        double lng,
        float accuracyMeters,
        boolean hasSpeed,
        float speedMetersPerSec,
        long locTimeMs
    ) {
        SharedPreferences prefs = getPrefs(context);
        if (!prefs.getBoolean(KEY_WALK_ACTIVE, false)) {
            return;
        }
        // Reject coarse/inaccurate fixes (> 25m) or stationary readings (< 0.35 m/s)
        if (accuracyMeters <= 0f || accuracyMeters > 25.0f) {
            return;
        }
        if (hasSpeed && speedMetersPerSec < 0.35f) {
            return;
        }

        boolean hasPrev = prefs.getBoolean(KEY_WALK_HAS_FIX, false);
        double prevLat = Double.longBitsToDouble(prefs.getLong(KEY_WALK_LAST_LAT, 0L));
        double prevLng = Double.longBitsToDouble(prefs.getLong(KEY_WALK_LAST_LNG, 0L));
        long prevTimeMs = prefs.getLong(KEY_WALK_LAST_LOC_MS, 0L);
        String route = prefs.getString(KEY_WALK_ROUTE, "");

        if (!hasPrev) {
            String pt = formatCoord(lat, lng);
            prefs.edit()
                .putBoolean(KEY_WALK_HAS_FIX, true)
                .putLong(KEY_WALK_LAST_LAT, Double.doubleToRawLongBits(lat))
                .putLong(KEY_WALK_LAST_LNG, Double.doubleToRawLongBits(lng))
                .putLong(KEY_WALK_LAST_LOC_MS, locTimeMs > 0 ? locTimeMs : System.currentTimeMillis())
                .putString(KEY_WALK_ROUTE, pt)
                .apply();
            return;
        }

        double deltaKm = haversineKm(prevLat, prevLng, lat, lng);
        double deltaMeters = deltaKm * 1000.0;
        long nowMs = locTimeMs > 0 ? locTimeMs : System.currentTimeMillis();
        double dtSec = Math.max(0.5, (nowMs - prevTimeMs) / 1000.0);
        double impliedSpeedMps = deltaMeters / dtSec;

        // Require >= 3m real displacement and realistic human speed (>= 0.35 m/s, <= 12 m/s)
        if (deltaMeters < 3.0 || deltaMeters > 250.0 || impliedSpeedMps < 0.35) {
            return;
        }

        float totalKm = prefs.getFloat(KEY_WALK_GPS_KM, 0f) + (float) deltaKm;
        String nextRoute = appendRoutePoint(route, formatCoord(lat, lng));

        prefs.edit()
            .putFloat(KEY_WALK_GPS_KM, totalKm)
            .putLong(KEY_WALK_LAST_LAT, Double.doubleToRawLongBits(lat))
            .putLong(KEY_WALK_LAST_LNG, Double.doubleToRawLongBits(lng))
            .putLong(KEY_WALK_LAST_LOC_MS, nowMs)
            .putString(KEY_WALK_ROUTE, nextRoute)
            .apply();
    }

    public static synchronized WalkSnapshot getWalkSnapshot(Context context) {
        SharedPreferences prefs = getPrefs(context);
        boolean active = prefs.getBoolean(KEY_WALK_ACTIVE, false);
        long startMs = prefs.getLong(KEY_WALK_START_MS, 0L);
        int walkSteps = Math.max(0, prefs.getInt(KEY_WALK_STEPS, 0));
        double gpsKm = Math.max(0.0, prefs.getFloat(KEY_WALK_GPS_KM, 0f));
        float heightCm = prefs.getFloat(KEY_WALK_HEIGHT_CM, 170f);
        if (heightCm < 100f || heightCm > 250f) {
            heightCm = 170f;
        }
        String route = prefs.getString(KEY_WALK_ROUTE, "");

        int elapsedSec = 0;
        if (active && startMs > 0L) {
            elapsedSec = (int) Math.max(0L, (System.currentTimeMillis() - startMs) / 1000L);
        }

        double stepDistKm = (walkSteps * (heightCm * 0.00415)) / 1000.0;
        double effectiveKm = gpsKm >= 0.01 ? gpsKm : stepDistKm;

        String paceStr = "--:--";
        if (effectiveKm >= 0.04 && elapsedSec >= 10) {
            double minsPerKm = (elapsedSec / 60.0) / effectiveKm;
            int mins = (int) Math.floor(minsPerKm);
            int secs = (int) Math.round((minsPerKm - mins) * 60.0);
            if (secs >= 60) secs = 59;
            paceStr = String.format(Locale.US, "%d:%02d/km", mins, secs);
        }

        return new WalkSnapshot(
            active,
            startMs,
            elapsedSec,
            walkSteps,
            gpsKm,
            effectiveKm,
            paceStr,
            route
        );
    }

    private static String formatCoord(double lat, double lng) {
        return String.format(Locale.US, "%.6f,%.6f", lat, lng);
    }

    private static String appendRoutePoint(String current, String pt) {
        if (current == null || current.isEmpty()) {
            return pt;
        }
        String combined = current + ";" + pt;
        String[] parts = combined.split(";");
        if (parts.length <= MAX_ROUTE_POINTS) {
            return combined;
        }
        StringBuilder sb = new StringBuilder();
        int start = parts.length - MAX_ROUTE_POINTS;
        for (int i = start; i < parts.length; i++) {
            if (sb.length() > 0) sb.append(';');
            sb.append(parts[i]);
        }
        return sb.toString();
    }

    private static double haversineKm(double lat1, double lng1, double lat2, double lng2) {
        double r = 6371.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLng = Math.toRadians(lng2 - lng1);
        double a =
            Math.sin(dLat / 2.0) * Math.sin(dLat / 2.0) +
            Math.cos(Math.toRadians(lat1)) *
                Math.cos(Math.toRadians(lat2)) *
                Math.sin(dLng / 2.0) *
                Math.sin(dLng / 2.0);
        return 2.0 * r * Math.asin(Math.min(1.0, Math.sqrt(a)));
    }
}
