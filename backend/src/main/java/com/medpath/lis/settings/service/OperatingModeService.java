package com.medpath.lis.settings.service;

import com.medpath.lis.settings.domain.model.OperatingModeSettings;

public interface OperatingModeService {
    OperatingModeSettings current();
    boolean isMultiStaffEnabled();
    OperatingModeSettings setMultiStaffEnabled(boolean enabled, String actorUsername);
    OperatingModeSettings setIdleTimeoutMinutes(int minutes, String actorUsername);
    OperatingModeSettings setSessionTimeoutPolicy(boolean enabled, int minutes, String actorUsername);
}
