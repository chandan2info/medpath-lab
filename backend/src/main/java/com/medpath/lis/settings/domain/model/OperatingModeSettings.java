package com.medpath.lis.settings.domain.model;

/** Persisted runtime settings for operating mode and session security. */
public record OperatingModeSettings(int schemaVersion, boolean multiStaffEnabled, int idleTimeoutMinutes) {
    public static final int DEFAULT_IDLE_TIMEOUT_MINUTES = 30;
    public static final int MIN_IDLE_TIMEOUT_MINUTES = 5;
    public static final int MAX_IDLE_TIMEOUT_MINUTES = 30;

    public OperatingModeSettings {
        if (idleTimeoutMinutes == 0) idleTimeoutMinutes = DEFAULT_IDLE_TIMEOUT_MINUTES;
        if (idleTimeoutMinutes < MIN_IDLE_TIMEOUT_MINUTES || idleTimeoutMinutes > MAX_IDLE_TIMEOUT_MINUTES) {
            throw new IllegalArgumentException("Idle timeout must be between 5 and 30 minutes.");
        }
    }

    public OperatingModeSettings(int schemaVersion, boolean multiStaffEnabled) {
        this(schemaVersion, multiStaffEnabled, DEFAULT_IDLE_TIMEOUT_MINUTES);
    }

    public static OperatingModeSettings defaults() {
        return new OperatingModeSettings(1, false, DEFAULT_IDLE_TIMEOUT_MINUTES);
    }
}
