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
        this.tokenService.setIdleTimeoutMinutes(repository.load().idleTimeoutMinutes());
    }

    @Override public OperatingModeSettings current() { return repository.load(); }
    @Override public boolean isMultiStaffEnabled() { return current().multiStaffEnabled(); }

    @Override
    public synchronized OperatingModeSettings setMultiStaffEnabled(boolean enabled, String actorUsername) {
        OperatingModeSettings current = repository.load();
        if (current.multiStaffEnabled() == enabled) return current;
        OperatingModeSettings updated = new OperatingModeSettings(1, enabled, current.idleTimeoutMinutes());
        repository.save(updated);
        if (!enabled) tokenService.revokeAllForNonAdministrators();
        log.info("Operating mode changed: multiStaffEnabled={}, actor={}", enabled, safe(actorUsername));
        return updated;
    }

    @Override
    public synchronized OperatingModeSettings setIdleTimeoutMinutes(int minutes, String actorUsername) {
        if (minutes < OperatingModeSettings.MIN_IDLE_TIMEOUT_MINUTES
                || minutes > OperatingModeSettings.MAX_IDLE_TIMEOUT_MINUTES) {
            throw new IllegalArgumentException("Idle timeout must be between 5 and 30 minutes.");
        }
        OperatingModeSettings current = repository.load();
        if (current.idleTimeoutMinutes() == minutes) return current;
        OperatingModeSettings updated = new OperatingModeSettings(1, current.multiStaffEnabled(), minutes);
        repository.save(updated);
        tokenService.setIdleTimeoutMinutes(minutes);
        log.info("Session idle timeout changed: minutes={}, actor={}", minutes, safe(actorUsername));
        return updated;
    }

    private String safe(String value) {
        if (value == null) return "unknown";
        return value.replaceAll("[\\r\\n\\t]", "_");
    }
}
