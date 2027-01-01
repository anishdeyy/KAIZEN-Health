package com.kaizen.health;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Persists daily midnight step baselines in SharedPreferences keyed by local YYYY-MM-DD
 * and handles device reboot resets where cumulative hardware Sensor.TYPE_STEP_COUNTER resets.
 */
public final class StepCounterStore {

    private static final String PREFS_NAME = "kaizen_step_counter_prefs";
    private static final String KEY_DATE = "baseline_date";
    private static final String KEY_BASELINE = "baseline_cumulative";
    private static final String KEY_LAST_SENSOR = "last_sensor_cumulative";
    private static final String KEY_CARRYOVER = "carryover_steps";
    private static final String KEY_TODAY_STEPS = "today_steps";
    private static final String KEY_DETECTOR_EXTRA = "detector_extra_steps";
    private static final String KEY_TRACKING_ENABLED = "tracking_enabled";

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
        int baseSteps = Math.max(0, prefs.getInt(KEY_TODAY_STEPS, 0));
        int extra = Math.max(0, prefs.getInt(KEY_DETECTOR_EXTRA, 0));
        return baseSteps + extra;
    }

    /**
     * Reconciles a new cumulative Sensor.TYPE_STEP_COUNTER reading since boot against
     * today's saved baseline, resetting at midnight and preserving steps across reboots.
     */
    public static synchronized int recordCumulativeSteps(Context context, float sensorTotal) {
        SharedPreferences prefs = getPrefs(context);
        String today = getTodayLocalDate();
        String savedDate = prefs.getString(KEY_DATE, "");
        float baseline = prefs.getFloat(KEY_BASELINE, -1f);
        float lastSensor = prefs.getFloat(KEY_LAST_SENSOR, -1f);
        int carryover = Math.max(0, prefs.getInt(KEY_CARRYOVER, 0));
        int prevToday = Math.max(0, prefs.getInt(KEY_TODAY_STEPS, 0));

        int computedSteps;
        if (!today.equals(savedDate)) {
            // New day: start fresh baseline at current hardware cumulative reading
            baseline = sensorTotal;
            carryover = 0;
            computedSteps = 0;
        } else if (baseline < 0f) {
            // First cumulative sensor reading recorded today
            baseline = sensorTotal;
            computedSteps = carryover;
        } else if (sensorTotal < baseline || (lastSensor >= 0f && sensorTotal + 5f < lastSensor)) {
            // Hardware sensor counter reset after device reboot: preserve pre-reboot steps
            carryover = Math.max(carryover, prevToday);
            baseline = sensorTotal;
            computedSteps = carryover;
        } else {
            computedSteps = carryover + Math.max(0, Math.round(sensorTotal - baseline));
        }

        prefs.edit()
            .putString(KEY_DATE, today)
            .putFloat(KEY_BASELINE, baseline)
            .putFloat(KEY_LAST_SENSOR, sensorTotal)
            .putInt(KEY_CARRYOVER, carryover)
            .putInt(KEY_TODAY_STEPS, computedSteps)
            .putInt(KEY_DETECTOR_EXTRA, 0)
            .apply();

        return computedSteps;
    }

    /**
     * Provides instant 1-step UI increments from Sensor.TYPE_STEP_DETECTOR while
     * Sensor.TYPE_STEP_COUNTER batches settle; cleared cleanly when TYPE_STEP_COUNTER updates.
     */
    public static synchronized int recordDetectorStep(Context context) {
        SharedPreferences prefs = getPrefs(context);
        String today = getTodayLocalDate();
        String savedDate = prefs.getString(KEY_DATE, "");

        if (!today.equals(savedDate)) {
            prefs.edit()
                .putString(KEY_DATE, today)
                .putFloat(KEY_BASELINE, -1f)
                .putFloat(KEY_LAST_SENSOR, -1f)
                .putInt(KEY_CARRYOVER, 0)
                .putInt(KEY_TODAY_STEPS, 0)
                .putInt(KEY_DETECTOR_EXTRA, 1)
                .apply();
            return 1;
        }

        int baseSteps = Math.max(0, prefs.getInt(KEY_TODAY_STEPS, 0));
        int nextExtra = Math.min(25, Math.max(0, prefs.getInt(KEY_DETECTOR_EXTRA, 0)) + 1);
        prefs.edit().putInt(KEY_DETECTOR_EXTRA, nextExtra).apply();
        return baseSteps + nextExtra;
    }
}
