package com.medpath.lis.auth.security;

import com.medpath.lis.auth.constants.AuthConstants;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Tracks consecutive failed login attempts per normalized username.
 * The in-memory policy is appropriate for the single-user local deployment;
 * all attempts are reset when the backend process restarts.
 */
@Service
public class LoginAttemptTracker {
    private final Clock clock;
    private final Map<String, AttemptState> attempts = new LinkedHashMap<>();

    public LoginAttemptTracker() {
        this(Clock.systemUTC());
    }

    LoginAttemptTracker(Clock clock) {
        this.clock = clock;
    }

    public synchronized boolean isLocked(String username) {
        AttemptState state = attempts.get(username);
        if (state == null) return false;

        Instant now = clock.instant();
        if (state.lockedUntil() == null) return false;
        if (!now.isBefore(state.lockedUntil())) {
            attempts.remove(username);
            return false;
        }
        return true;
    }

    public synchronized void recordFailure(String username) {
        Instant now = clock.instant();
        AttemptState current = attempts.get(username);
        if (current != null && current.lockedUntil() != null && now.isBefore(current.lockedUntil())) {
            return;
        }

        int failures = current == null || current.lockedUntil() != null ? 1 : current.failures() + 1;
        Instant lockedUntil = failures >= AuthConstants.MAX_FAILED_LOGIN_ATTEMPTS
                ? now.plus(Duration.ofMinutes(AuthConstants.LOGIN_LOCKOUT_MINUTES))
                : null;

        if (current == null && attempts.size() >= AuthConstants.MAX_TRACKED_LOGIN_IDENTIFIERS) {
            evictOldestEntry();
        }
        attempts.put(username, new AttemptState(failures, lockedUntil));
    }

    public synchronized void recordSuccess(String username) {
        attempts.remove(username);
    }

    private void evictOldestEntry() {
        String oldestKey = attempts.keySet().iterator().next();
        attempts.remove(oldestKey);
    }

    private record AttemptState(int failures, Instant lockedUntil) {}
}
