package com.medpath.lis.settings.domain.model;

/** Persisted runtime operating-mode settings. */
public record OperatingModeSettings(int schemaVersion, boolean multiStaffEnabled) {
    public static OperatingModeSettings defaults() {
        return new OperatingModeSettings(1, false);
    }
}
