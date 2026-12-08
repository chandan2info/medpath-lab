package com.medpath.lis.settings.service.impl;

import com.medpath.lis.auth.security.LocalTokenService;
import com.medpath.lis.settings.domain.model.OperatingModeSettings;
import com.medpath.lis.settings.repository.OperatingModeSettingsRepository;
import com.medpath.lis.settings.service.OperatingModeService;
import com.medpath.lis.system.service.AdminAuditService;
import org.springframework.beans.factory.annotation.Autowired;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

@Service
public class OperatingModeServiceImpl implements OperatingModeService {
    private static final Logger log = LoggerFactory.getLogger(OperatingModeServiceImpl.class);
    private final OperatingModeSettingsRepository repository;
    private final LocalTokenService tokenService;
    private final AdminAuditService auditService;

    @Autowired
    public OperatingModeServiceImpl(OperatingModeSettingsRepository repository, LocalTokenService tokenService,
                                    AdminAuditService auditService) {
        this.repository = repository;
        this.tokenService = tokenService;
        this.auditService = auditService;
        OperatingModeSettings initial = repository.load();
        this.tokenService.setIdleTimeoutPolicy(initial.idleTimeoutEnabled(), initial.idleTimeoutMinutes());
    }

    public OperatingModeServiceImpl(OperatingModeSettingsRepository repository, LocalTokenService tokenService) {
        this(repository, tokenService, null);
    }

    @Override public OperatingModeSettings current() { return repository.load(); }
    @Override public boolean isMultiStaffEnabled() { return current().multiStaffEnabled(); }

    @Override
    public synchronized OperatingModeSettings setMultiStaffEnabled(boolean enabled, String actorUsername) {
        OperatingModeSettings current = repository.load();
        if (current.multiStaffEnabled() == enabled) return current;
        OperatingModeSettings updated = new OperatingModeSettings(1, enabled, current.idleTimeoutMinutes(), current.idleTimeoutEnabled());
        repository.save(updated);
        if (!enabled) tokenService.revokeAllForNonAdministrators();
        log.info("Operating mode changed: multiStaffEnabled={}, actor={}", enabled, safe(actorUsername));
        return updated;
    }

    @Override
    public synchronized OperatingModeSettings setIdleTimeoutMinutes(int minutes, String actorUsername) {
        return setSessionTimeoutPolicy(current().idleTimeoutEnabled(), minutes, actorUsername);
    }

    @Override
    public synchronized OperatingModeSettings setSessionTimeoutPolicy(boolean enabled, int minutes, String actorUsername) {
        if (minutes < OperatingModeSettings.MIN_IDLE_TIMEOUT_MINUTES
                || minutes > OperatingModeSettings.MAX_IDLE_TIMEOUT_MINUTES) {
            throw new IllegalArgumentException("Idle timeout must be between 5 and 30 minutes.");
        }
        OperatingModeSettings current = repository.load();
        if (current.idleTimeoutMinutes() == minutes && current.idleTimeoutEnabled() == enabled) return current;
        OperatingModeSettings updated = new OperatingModeSettings(1, current.multiStaffEnabled(), minutes, enabled);
        repository.save(updated);
        tokenService.setIdleTimeoutPolicy(enabled, minutes);
        String previous = current.idleTimeoutEnabled()
                ? "Enabled (" + current.idleTimeoutMinutes() + " minutes)" : "Disabled";
        String next = enabled ? "Enabled (" + minutes + " minutes)" : "Disabled";
        if (auditService != null) {
            auditService.record(safe(actorUsername), "SESSION_TIMEOUT_POLICY_UPDATED", "SECURITY",
                    "Automatic session timeout changed from " + previous + " to " + next + ".", "SUCCESS");
        }
        log.info("Session timeout policy changed: enabled={}, minutes={}, actor={}",
                enabled, minutes, safe(actorUsername));
        return updated;
    }

    private String safe(String value) {
        if (value == null) return "unknown";
        return value.replaceAll("[\\r\\n\\t]", "_");
    }
}
