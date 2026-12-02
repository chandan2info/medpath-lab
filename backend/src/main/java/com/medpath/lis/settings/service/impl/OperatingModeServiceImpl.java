package com.medpath.lis.settings.service.impl;

import com.medpath.lis.auth.security.LocalTokenService;
import com.medpath.lis.settings.domain.model.OperatingModeSettings;
import com.medpath.lis.settings.repository.OperatingModeSettingsRepository;
import com.medpath.lis.settings.service.OperatingModeService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

@Service
public class OperatingModeServiceImpl implements OperatingModeService {
    private static final Logger log = LoggerFactory.getLogger(OperatingModeServiceImpl.class);
    private final OperatingModeSettingsRepository repository;
    private final LocalTokenService tokenService;

    public OperatingModeServiceImpl(OperatingModeSettingsRepository repository, LocalTokenService tokenService) {
        this.repository = repository;
        this.tokenService = tokenService;
    }

    @Override
    public OperatingModeSettings current() {
        return repository.load();
    }

    @Override
    public boolean isMultiStaffEnabled() {
        return current().multiStaffEnabled();
    }

    @Override
    public synchronized OperatingModeSettings setMultiStaffEnabled(boolean enabled, String actorUsername) {
        OperatingModeSettings current = repository.load();
        if (current.multiStaffEnabled() == enabled) return current;
        OperatingModeSettings updated = new OperatingModeSettings(1, enabled);
        repository.save(updated);
        if (!enabled) tokenService.revokeAllForNonAdministrators();
        log.info("Operating mode changed: multiStaffEnabled={}, actor={}", enabled, safe(actorUsername));
        return updated;
    }

    private String safe(String value) {
        if (value == null) return "unknown";
        return value.replaceAll("[\\r\\n\\t]", "_");
    }
}
