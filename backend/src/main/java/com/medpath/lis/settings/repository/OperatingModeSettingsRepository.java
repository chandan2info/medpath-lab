package com.medpath.lis.settings.repository;

import com.medpath.lis.settings.domain.model.OperatingModeSettings;

public interface OperatingModeSettingsRepository {
    OperatingModeSettings load();
    void save(OperatingModeSettings settings);
}
