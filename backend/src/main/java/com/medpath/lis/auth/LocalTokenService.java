package com.medpath.lis.auth;

import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class LocalTokenService {
    public static final long IDLE_TIMEOUT_SECONDS = Duration.ofMinutes(30).toSeconds();

    public record Session(MedPathUser user, Instant lastActivityAt) {}

    private final SecureRandom secureRandom = new SecureRandom();
    private final Map<String, Session> sessions = new ConcurrentHashMap<>();

    public String issue(MedPathUser user) {
        byte[] bytes = new byte[32];
        secureRandom.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        sessions.put(token, new Session(user, Instant.now()));
        return token;
    }

    public Optional<MedPathUser> authenticate(String token) {
        Session session = sessions.get(token);
        if (session == null) return Optional.empty();
        Instant now = Instant.now();
        if (now.isAfter(session.lastActivityAt().plusSeconds(IDLE_TIMEOUT_SECONDS))) {
            sessions.remove(token);
            return Optional.empty();
        }
        sessions.put(token, new Session(session.user(), now));
        return Optional.of(session.user());
    }

    public void revoke(String token) {
        if (token != null && !token.isBlank()) sessions.remove(token);
    }
}
