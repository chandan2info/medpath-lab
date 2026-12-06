package com.medpath.lis.auth.model.dto;

import com.medpath.lis.auth.service.AuthService;

/** Login projection. userId remains an internal key; staffCode is safe for operator-facing display. */
public record AuthResponse(String accessToken, String tokenType, long expiresInSeconds,
                           String userId, String staffCode, String username, String displayName, String role) {
    public AuthResponse(String accessToken, String tokenType, long expiresInSeconds,
                        String userId, String username, String displayName, String role) {
        this(accessToken, tokenType, expiresInSeconds, userId, "", username, displayName, role);
    }
    public static AuthResponse from(AuthService.AuthSession session) {
        return new AuthResponse(session.accessToken(), session.tokenType(), session.expiresInSeconds(),
                session.userId(), session.staffCode(), session.username(), session.displayName(), session.role());
    }
}
