package com.medpath.lis.auth.security;

import com.medpath.lis.auth.constants.AuthConstants;
import com.medpath.lis.auth.domain.model.MedPathUser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class LocalTokenService {
    private static final Logger log = LoggerFactory.getLogger(LocalTokenService.class);
    private volatile long idleTimeoutSeconds = 30 * 60L;
    private volatile boolean idleTimeoutEnabled = true;

    public void setIdleTimeoutMinutes(int minutes) {
        if (minutes < 5 || minutes > 30) throw new IllegalArgumentException("Idle timeout must be between 5 and 30 minutes.");
        this.idleTimeoutSeconds = minutes * 60L;
    }

    public long idleTimeoutSeconds() { return idleTimeoutSeconds; }

    public void setIdleTimeoutPolicy(boolean enabled, int minutes) {
        setIdleTimeoutMinutes(minutes);
        this.idleTimeoutEnabled = enabled;
    }

    public boolean idleTimeoutEnabled() { return idleTimeoutEnabled; }

    public record Session(MedPathUser user, Instant lastActivityAt) {}

    private final SecureRandom secureRandom = new SecureRandom();
    private final Map<String, Session> sessions = new ConcurrentHashMap<>();

    public String issue(MedPathUser user) {
        byte[] bytes = new byte[32];
        secureRandom.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        sessions.put(token, new Session(user, Instant.now()));
        log.debug("Issued local session: username={}, userId={}", user.username(), user.id());
        return token;
    }

    public Optional<MedPathUser> authenticate(String token) {
        return authenticate(token, true);
    }

    public Optional<MedPathUser> authenticate(String token, boolean refreshActivity) {
        Session session = sessions.get(token);
        if (session == null) return Optional.empty();
        Instant now = Instant.now();
        if (idleTimeoutEnabled && now.isAfter(session.lastActivityAt().plusSeconds(idleTimeoutSeconds))) {
            sessions.remove(token);
            log.info("Local session expired due to inactivity: username={}, userId={}",
                    session.user().username(), session.user().id());
            return Optional.empty();
        }
        if (refreshActivity) sessions.put(token, new Session(session.user(), now));
        return Optional.of(session.user());
    }

    public void revokeAllForUser(UUID userId) {
        sessions.entrySet().removeIf(entry -> entry.getValue().user().id().equals(userId));
        log.info("Revoked active sessions for userId={}", userId);
    }

    public void revokeAllForNonAdministrators() {
        int before = sessions.size();
        sessions.entrySet().removeIf(entry ->
                !AuthConstants.ADMINISTRATOR_ROLE.equals(entry.getValue().user().role()));
        log.info("Revoked non-administrator sessions: count={}", before - sessions.size());
    }

    public void revoke(String token) {
        if (token != null && !token.isBlank()) {
            Session removed = sessions.remove(token);
            if (removed != null) {
                log.debug("Revoked local session: username={}, userId={}",
                        removed.user().username(), removed.user().id());
            }
        }
    }
}
