package com.medpath.lis.settings.domain.model;

/** Persisted runtime settings for operating mode and session security. */
public record OperatingModeSettings(int schemaVersion, boolean multiStaffEnabled,
                                    int idleTimeoutMinutes, Boolean idleTimeoutEnabled) {
    public static final int DEFAULT_IDLE_TIMEOUT_MINUTES = 30;
    public static final int MIN_IDLE_TIMEOUT_MINUTES = 5;
    public static final int MAX_IDLE_TIMEOUT_MINUTES = 30;

    public OperatingModeSettings {
        if (idleTimeoutMinutes == 0) idleTimeoutMinutes = DEFAULT_IDLE_TIMEOUT_MINUTES;
        if (idleTimeoutMinutes < MIN_IDLE_TIMEOUT_MINUTES || idleTimeoutMinutes > MAX_IDLE_TIMEOUT_MINUTES) {
            throw new IllegalArgumentException("Idle timeout must be between 5 and 30 minutes.");
        }
        // Older settings.json files do not contain this field; preserve the previous enabled-by-default policy.
        if (idleTimeoutEnabled == null) idleTimeoutEnabled = true;
    }

    public OperatingModeSettings(int schemaVersion, boolean multiStaffEnabled, int idleTimeoutMinutes) {
        this(schemaVersion, multiStaffEnabled, idleTimeoutMinutes, true);
    }

    public OperatingModeSettings(int schemaVersion, boolean multiStaffEnabled) {
        this(schemaVersion, multiStaffEnabled, DEFAULT_IDLE_TIMEOUT_MINUTES, true);
    }

    public static OperatingModeSettings defaults() {
        return new OperatingModeSettings(1, false, DEFAULT_IDLE_TIMEOUT_MINUTES, true);
    }
}
