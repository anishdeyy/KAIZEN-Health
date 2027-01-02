package com.kaizen.health;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Single-source-of-truth step store:
 * - On devices with hardware TYPE_STEP_COUNTER, hw_today_steps and hw_walk_steps come
 *   exclusively from TYPE_STEP_COUNTER deltas. Optimistic TYPE_STEP_DETECTOR ticks
 *   are held separately in pending_detector_ticks and cleared whenever TYPE_STEP_COUNTER
 *   delivers an authoritative batch so steps NEVER double-count (+30% eliminated).
 * - On legacy devices without hardware step sensors, fallback verified steps increment directly.
 */
public final class StepCounterStore {

    private static final String PREFS_NAME = "kaizen_step_counter_prefs";
    private static final String KEY_DATE = "baseline_date";
    private static final String KEY_LAST_SENSOR = "last_sensor_cumulative";
    private static final String KEY_TODAY_STEPS = "today_steps";
    private static final String KEY_PENDING_DETECTOR = "pending_detector_ticks";
    private static final String KEY_TRACKING_ENABLED = "tracking_enabled";

    private static final String KEY_CADENCE_SPM = "recent_cadence_spm";

    // Persistent Live Walk / Run session keys
    private static final String KEY_WALK_ACTIVE = "walk_active";
    private static final String KEY_WALK_PAUSED = "walk_paused";
    private static final String KEY_WALK_START_MS = "walk_start_ms";
    private static final String KEY_WALK_PAUSED_AT_MS = "walk_paused_at_ms";
    private static final String KEY_WALK_PAUSED_TOTAL_MS = "walk_paused_total_ms";
    private static final String KEY_WALK_STEPS = "walk_steps";
    private static final String KEY_WALK_GPS_ENABLED = "walk_gps_enabled";
    private static final String KEY_WALK_GPS_KM = "walk_gps_distance_km";
    private static final String KEY_WALK_GPS_FIX_STREAK = "walk_gps_fix_streak";
    private static final String KEY_WALK_LAST_ACC = "walk_last_gps_acc";
    private static final String KEY_WALK_LAST_LOC_MS = "walk_last_loc_ms";
    private static final String KEY_WALK_LAST_LAT = "walk_last_lat";
    private static final String KEY_WALK_LAST_LNG = "walk_last_lng";
    private static final String KEY_WALK_HAS_FIX = "walk_has_last_fix";
    private static final String KEY_WALK_HEIGHT_CM = "walk_height_cm";
    private static final String KEY_WALK_ROUTE = "walk_route_points";

    public static final String KEY_PENDING_WALK_SAVE = "kaizen_pending_walk_save";
    private static final int MAX_PENDING_OPTIMISTIC_TICKS = 6;
    private static final int MAX_ROUTE_POINTS = 300;

    public static final class WalkSnapshot {
        public final boolean active;
        public final boolean paused;
        public final long startedAtMs;
        public final int durationSec;
        public final int steps;
        public final boolean gpsEnabled;
        public final boolean gpsLocked;
        public final double gpsDistanceKm;
        public final double distanceKm;
        public final String paceStr;
        public final String routePoints;

        public WalkSnapshot(
            boolean active,
            boolean paused,
            long startedAtMs,
            int durationSec,
            int steps,
            boolean gpsEnabled,
            boolean gpsLocked,
            double gpsDistanceKm,
            double distanceKm,
            String paceStr,
            String routePoints
        ) {
            this.active = active;
            this.paused = paused;
            this.startedAtMs = startedAtMs;
            this.durationSec = durationSec;
            this.steps = steps;
            this.gpsEnabled = gpsEnabled;
            this.gpsLocked = gpsLocked;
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

    public static double computeAdaptiveStepMeters(double cadenceSpm, double heightCm) {
        double safeHeight = (heightCm >= 100.0 && heightCm <= 250.0) ? heightCm : 170.0;
        double baseMeters;
        if (cadenceSpm > 120.0) {
            baseMeters = 0.80;
        } else if (cadenceSpm >= 95.0) {
            baseMeters = 0.69;
        } else {
            baseMeters = 0.58;
        }
        return baseMeters * (safeHeight / 170.0);
    }

    public static synchronized void recordRecentCadenceSpm(Context context, double spm) {
        if (spm <= 0.0 || !Double.isFinite(spm)) return;
        SharedPreferences prefs = getPrefs(context);
        float prev = prefs.getFloat(KEY_CADENCE_SPM, 88.0f);
        float smoothed = (float) (prev * 0.65 + Math.max(30.0, Math.min(200.0, spm)) * 0.35);
        prefs.edit().putFloat(KEY_CADENCE_SPM, smoothed).apply();
    }

    public static synchronized int getTodaySteps(Context context) {
        SharedPreferences prefs = getPrefs(context);
        String today = getTodayLocalDate();
        String savedDate = prefs.getString(KEY_DATE, "");
        if (!today.equals(savedDate)) {
            return 0;
        }
        int baseSteps = Math.max(0, prefs.getInt(KEY_TODAY_STEPS, 0));
        int pending = Math.max(0, prefs.getInt(KEY_PENDING_DETECTOR, 0));
        return baseSteps + pending;
    }

    /**
     * Records a live 1-step optimistic UI tick from hardware TYPE_STEP_DETECTOR.
     * Bounded and NOT added permanently; cleared cleanly when authoritative
     * Sensor.TYPE_STEP_COUNTER delivers its reconciled delta.
     */
    public static synchronized int recordOptimisticDetectorTick(Context context) {
        SharedPreferences prefs = getPrefs(context);
        String today = getTodayLocalDate();
        String savedDate = prefs.getString(KEY_DATE, "");

        int base = today.equals(savedDate) ? Math.max(0, prefs.getInt(KEY_TODAY_STEPS, 0)) : 0;
        int prevPending = today.equals(savedDate) ? Math.max(0, prefs.getInt(KEY_PENDING_DETECTOR, 0)) : 0;
        int nextPending = Math.min(MAX_PENDING_OPTIMISTIC_TICKS, prevPending + 1);

        prefs.edit()
            .putString(KEY_DATE, today)
            .putInt(KEY_TODAY_STEPS, base)
            .putInt(KEY_PENDING_DETECTOR, nextPending)
            .apply();

        return base + nextPending;
    }

    /**
     * Reconciles Sensor.TYPE_STEP_COUNTER (single authoritative hardware truth) for
     * both daily Home steps and active Live Walk steps, resetting optimistic ticks to 0.
     */
    public static synchronized int recordAuthoritativeHardwareCounter(
        Context context,
        float sensorTotal
    ) {
        SharedPreferences prefs = getPrefs(context);
        String today = getTodayLocalDate();
        String savedDate = prefs.getString(KEY_DATE, "");
        float lastSensor = prefs.getFloat(KEY_LAST_SENSOR, -1f);
        int todaySteps = today.equals(savedDate) ? Math.max(0, prefs.getInt(KEY_TODAY_STEPS, 0)) : 0;
        int delta = 0;

        if (!today.equals(savedDate)) {
            todaySteps = 0;
        } else if (lastSensor < 0f) {
            // First baseline sample after fresh install
            delta = 0;
        } else if (sensorTotal + 5f < lastSensor) {
            // Hardware sensor counter reset after device reboot
            delta = Math.max(0, Math.round(sensorTotal));
            if (delta <= 25000) {
                todaySteps += delta;
            } else {
                delta = 0;
            }
        } else if (sensorTotal > lastSensor) {
            int rawDelta = Math.round(sensorTotal - lastSensor);
            if (rawDelta > 0 && rawDelta <= 25000) {
                delta = rawDelta;
                todaySteps += delta;
            }
        }

        SharedPreferences.Editor ed = prefs.edit()
            .putString(KEY_DATE, today)
            .putFloat(KEY_LAST_SENSOR, sensorTotal)
            .putInt(KEY_TODAY_STEPS, todaySteps)
            .putInt(KEY_PENDING_DETECTOR, 0);

        if (
            delta > 0
                && prefs.getBoolean(KEY_WALK_ACTIVE, false)
                && !prefs.getBoolean(KEY_WALK_PAUSED, false)
        ) {
            int prevWalk = Math.max(0, prefs.getInt(KEY_WALK_STEPS, 0));
            ed.putInt(KEY_WALK_STEPS, prevWalk + delta);
        }
        ed.apply();
        return todaySteps;
    }

    /**
     * Used ONLY on legacy phones where both TYPE_STEP_COUNTER and TYPE_STEP_DETECTOR
     * are unavailable (accelerometer fallback).
     */
    public static synchronized int addLegacyFallbackSteps(Context context, int delta) {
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
            .putInt(KEY_TODAY_STEPS, nextTotal)
            .putInt(KEY_PENDING_DETECTOR, 0);

        if (prefs.getBoolean(KEY_WALK_ACTIVE, false) && !prefs.getBoolean(KEY_WALK_PAUSED, false)) {
            int prevWalk = Math.max(0, prefs.getInt(KEY_WALK_STEPS, 0));
            ed.putInt(KEY_WALK_STEPS, prevWalk + delta);
        }
        ed.apply();
        return nextTotal;
    }

    public static synchronized boolean isWalkActive(Context context) {
        return getPrefs(context).getBoolean(KEY_WALK_ACTIVE, false);
    }

    public static synchronized boolean isWalkPaused(Context context) {
        SharedPreferences prefs = getPrefs(context);
        return prefs.getBoolean(KEY_WALK_ACTIVE, false) && prefs.getBoolean(KEY_WALK_PAUSED, false);
    }

    public static synchronized boolean isWalkGpsEnabled(Context context) {
        return getPrefs(context).getBoolean(KEY_WALK_GPS_ENABLED, true);
    }

    public static synchronized WalkSnapshot setWalkGpsEnabled(Context context, boolean enabled) {
        getPrefs(context).edit()
            .putBoolean(KEY_WALK_GPS_ENABLED, enabled)
            .putBoolean(KEY_WALK_HAS_FIX, false)
            .apply();
        return getWalkSnapshot(context);
    }

    public static synchronized WalkSnapshot startWalk(Context context, double heightCm, boolean gpsEnabled) {
        double safeHeight = (heightCm >= 100.0 && heightCm <= 250.0) ? heightCm : 170.0;
        long now = System.currentTimeMillis();
        getPrefs(context).edit()
            .putBoolean(KEY_WALK_ACTIVE, true)
            .putBoolean(KEY_WALK_PAUSED, false)
            .putLong(KEY_WALK_START_MS, now)
            .putLong(KEY_WALK_PAUSED_AT_MS, 0L)
            .putLong(KEY_WALK_PAUSED_TOTAL_MS, 0L)
            .putInt(KEY_WALK_STEPS, 0)
            .putInt(KEY_PENDING_DETECTOR, 0)
            .putBoolean(KEY_WALK_GPS_ENABLED, gpsEnabled)
            .putFloat(KEY_WALK_GPS_KM, 0f)
            .putInt(KEY_WALK_GPS_FIX_STREAK, 0)
            .putFloat(KEY_WALK_LAST_ACC, 999f)
            .putFloat(KEY_WALK_HEIGHT_CM, (float) safeHeight)
            .putBoolean(KEY_WALK_HAS_FIX, false)
            .putLong(KEY_WALK_LAST_LOC_MS, 0L)
            .putString(KEY_WALK_ROUTE, "")
            .apply();
        return getWalkSnapshot(context);
    }

    public static synchronized WalkSnapshot pauseWalk(Context context) {
        SharedPreferences prefs = getPrefs(context);
        if (!prefs.getBoolean(KEY_WALK_ACTIVE, false) || prefs.getBoolean(KEY_WALK_PAUSED, false)) {
            return getWalkSnapshot(context);
        }
        prefs.edit()
            .putBoolean(KEY_WALK_PAUSED, true)
            .putLong(KEY_WALK_PAUSED_AT_MS, System.currentTimeMillis())
            .apply();
        return getWalkSnapshot(context);
    }

    public static synchronized WalkSnapshot resumeWalk(Context context) {
        SharedPreferences prefs = getPrefs(context);
        if (!prefs.getBoolean(KEY_WALK_ACTIVE, false) || !prefs.getBoolean(KEY_WALK_PAUSED, false)) {
            return getWalkSnapshot(context);
        }
        long pausedAt = prefs.getLong(KEY_WALK_PAUSED_AT_MS, 0L);
        long prevPausedTotal = prefs.getLong(KEY_WALK_PAUSED_TOTAL_MS, 0L);
        long extraPause = pausedAt > 0L ? Math.max(0L, System.currentTimeMillis() - pausedAt) : 0L;
        prefs.edit()
            .putBoolean(KEY_WALK_PAUSED, false)
            .putLong(KEY_WALK_PAUSED_AT_MS, 0L)
            .putLong(KEY_WALK_PAUSED_TOTAL_MS, prevPausedTotal + extraPause)
            .putBoolean(KEY_WALK_HAS_FIX, false)
            .apply();
        return getWalkSnapshot(context);
    }

    public static synchronized WalkSnapshot stopWalk(Context context, boolean savePendingForAppResume) {
        WalkSnapshot finalSnap = getWalkSnapshot(context);
        SharedPreferences prefs = getPrefs(context);
        SharedPreferences.Editor ed = prefs.edit()
            .putBoolean(KEY_WALK_ACTIVE, false)
            .putBoolean(KEY_WALK_PAUSED, false);

        if (savePendingForAppResume && (finalSnap.steps > 0 || finalSnap.durationSec >= 3)) {
            try {
                JSONObject json = new JSONObject();
                json.put("date", getTodayLocalDate());
                json.put("todaySteps", getTodaySteps(context));
                json.put("steps", finalSnap.steps);
                json.put("distanceKm", finalSnap.distanceKm);
                json.put("durationSec", finalSnap.durationSec);
                json.put("paceStr", finalSnap.paceStr);
                json.put("routePoints", finalSnap.routePoints);
                json.put("savedAtMs", System.currentTimeMillis());
                ed.putString(KEY_PENDING_WALK_SAVE, json.toString());
            } catch (JSONException ignored) {
                // Ignore JSON error cleanly
            }
        }
        ed.apply();

        return new WalkSnapshot(
            false,
            false,
            finalSnap.startedAtMs,
            finalSnap.durationSec,
            finalSnap.steps,
            finalSnap.gpsEnabled,
            finalSnap.gpsLocked,
            finalSnap.gpsDistanceKm,
            finalSnap.distanceKm,
            finalSnap.paceStr,
            finalSnap.routePoints
        );
    }

    public static synchronized String consumePendingWalkSaveJson(Context context) {
        SharedPreferences prefs = getPrefs(context);
        String raw = prefs.getString(KEY_PENDING_WALK_SAVE, null);
        if (raw != null && !raw.isEmpty()) {
            prefs.edit().remove(KEY_PENDING_WALK_SAVE).apply();
            return raw;
        }
        return null;
    }

    /**
     * Records GPS accuracy & switches to GPS distance outdoors when accuracy <= 15m
     * and sustained movement >= 0.35 m/s is confirmed.
     */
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
        if (
            !prefs.getBoolean(KEY_WALK_ACTIVE, false)
                || prefs.getBoolean(KEY_WALK_PAUSED, false)
                || !prefs.getBoolean(KEY_WALK_GPS_ENABLED, true)
        ) {
            return;
        }

        long nowMs = locTimeMs > 0 ? locTimeMs : System.currentTimeMillis();
        prefs.edit()
            .putFloat(KEY_WALK_LAST_ACC, accuracyMeters)
            .putLong(KEY_WALK_LAST_LOC_MS, nowMs)
            .apply();

        // Outdoor GPS lock requires accuracy <= 15m and real motion (>= 0.35 m/s)
        if (accuracyMeters <= 0f || accuracyMeters > 15.0f) {
            return;
        }
        if (hasSpeed && speedMetersPerSec < 0.35f) {
            return;
        }

        boolean hasPrev = prefs.getBoolean(KEY_WALK_HAS_FIX, false);
        double prevLat = Double.longBitsToDouble(prefs.getLong(KEY_WALK_LAST_LAT, 0L));
        double prevLng = Double.longBitsToDouble(prefs.getLong(KEY_WALK_LAST_LNG, 0L));
        long prevTimeMs = prefs.getLong(KEY_WALK_LAST_LOC_MS, nowMs);
        String route = prefs.getString(KEY_WALK_ROUTE, "");

        if (!hasPrev) {
            String pt = formatCoord(lat, lng);
            prefs.edit()
                .putBoolean(KEY_WALK_HAS_FIX, true)
                .putLong(KEY_WALK_LAST_LAT, Double.doubleToRawLongBits(lat))
                .putLong(KEY_WALK_LAST_LNG, Double.doubleToRawLongBits(lng))
                .putString(KEY_WALK_ROUTE, pt)
                .apply();
            return;
        }

        double deltaKm = haversineKm(prevLat, prevLng, lat, lng);
        double deltaMeters = deltaKm * 1000.0;
        double dtSec = Math.max(0.5, (nowMs - prevTimeMs) / 1000.0);
        double impliedSpeedMps = deltaMeters / dtSec;

        if (deltaMeters < 3.0 || deltaMeters > 250.0 || impliedSpeedMps < 0.35) {
            return;
        }

        int streak = prefs.getInt(KEY_WALK_GPS_FIX_STREAK, 0) + 1;
        float totalKm = prefs.getFloat(KEY_WALK_GPS_KM, 0f) + (float) deltaKm;
        String nextRoute = appendRoutePoint(route, formatCoord(lat, lng));

        prefs.edit()
            .putInt(KEY_WALK_GPS_FIX_STREAK, streak)
            .putFloat(KEY_WALK_GPS_KM, totalKm)
            .putLong(KEY_WALK_LAST_LAT, Double.doubleToRawLongBits(lat))
            .putLong(KEY_WALK_LAST_LNG, Double.doubleToRawLongBits(lng))
            .putString(KEY_WALK_ROUTE, nextRoute)
            .apply();
    }

    public static synchronized WalkSnapshot getWalkSnapshot(Context context) {
        SharedPreferences prefs = getPrefs(context);
        boolean active = prefs.getBoolean(KEY_WALK_ACTIVE, false);
        boolean paused = active && prefs.getBoolean(KEY_WALK_PAUSED, false);
        long startMs = prefs.getLong(KEY_WALK_START_MS, 0L);
        long pausedAt = prefs.getLong(KEY_WALK_PAUSED_AT_MS, 0L);
        long pausedTotal = prefs.getLong(KEY_WALK_PAUSED_TOTAL_MS, 0L);
        int baseWalkSteps = Math.max(0, prefs.getInt(KEY_WALK_STEPS, 0));
        int pendingDetector = active && !paused ? Math.max(0, prefs.getInt(KEY_PENDING_DETECTOR, 0)) : 0;
        int walkSteps = baseWalkSteps + pendingDetector;

        boolean gpsEnabled = prefs.getBoolean(KEY_WALK_GPS_ENABLED, true);
        float lastAcc = prefs.getFloat(KEY_WALK_LAST_ACC, 999f);
        long lastLocMs = prefs.getLong(KEY_WALK_LAST_LOC_MS, 0L);
        boolean gpsLocked =
            active
                && !paused
                && gpsEnabled
                && lastAcc > 0f
                && lastAcc <= 15.0f
                && (System.currentTimeMillis() - lastLocMs) <= 15000L;

        double gpsKm = Math.max(0.0, prefs.getFloat(KEY_WALK_GPS_KM, 0f));
        int gpsStreak = prefs.getInt(KEY_WALK_GPS_FIX_STREAK, 0);
        float heightCm = prefs.getFloat(KEY_WALK_HEIGHT_CM, 170f);
        if (heightCm < 100f || heightCm > 250f) {
            heightCm = 170f;
        }
        String route = prefs.getString(KEY_WALK_ROUTE, "");

        int elapsedSec = 0;
        if (active && startMs > 0L) {
            long endRef = paused && pausedAt > 0L ? pausedAt : System.currentTimeMillis();
            long activeMs = Math.max(0L, endRef - startMs - pausedTotal);
            elapsedSec = (int) (activeMs / 1000L);
        }

        double cadenceSpm = elapsedSec >= 10 && walkSteps > 0
            ? (walkSteps * 60.0) / elapsedSec
            : prefs.getFloat(KEY_CADENCE_SPM, 88.0f);
        double stepMeters = computeAdaptiveStepMeters(cadenceSpm, heightCm);
        double stepDistKm = (walkSteps * stepMeters) / 1000.0;

        boolean useGpsDistance = gpsEnabled && gpsStreak >= 3 && gpsKm >= 0.025;
        double effectiveKm = useGpsDistance ? gpsKm : stepDistKm;

        String paceStr = "--:-- /km";
        if (effectiveKm >= 0.01 && elapsedSec >= 10) {
            double minsPerKm = (elapsedSec / 60.0) / effectiveKm;
            if (minsPerKm < 45.0) {
                int mins = (int) Math.floor(minsPerKm);
                int secs = (int) Math.round((minsPerKm - mins) * 60.0);
                if (secs >= 60) secs = 59;
                paceStr = String.format(Locale.US, "%02d:%02d /km", mins, secs);
            }
        }

        return new WalkSnapshot(
            active,
            paused,
            startMs,
            elapsedSec,
            walkSteps,
            gpsEnabled,
            gpsLocked,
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
