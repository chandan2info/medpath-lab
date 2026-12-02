package com.medpath.lis.settings.model.dto;

import com.medpath.lis.settings.domain.model.OperatingModeSettings;

public record OperatingModeResponse(boolean multiStaffEnabled, String mode) {
    public static OperatingModeResponse from(OperatingModeSettings settings) {
        return new OperatingModeResponse(settings.multiStaffEnabled(),
                settings.multiStaffEnabled() ? "MULTI_STAFF" : "SINGLE_OPERATOR");
    }
}
