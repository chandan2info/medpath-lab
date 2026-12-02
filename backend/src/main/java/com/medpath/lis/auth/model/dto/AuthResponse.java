package com.medpath.lis.auth.model.dto;

import com.medpath.lis.auth.service.AuthService;

public record AuthResponse(String accessToken, String tokenType, long expiresInSeconds,
                           String userId, String username, String displayName, String role) {
    public static AuthResponse from(AuthService.AuthSession session) {
        return new AuthResponse(session.accessToken(), session.tokenType(), session.expiresInSeconds(),
                session.userId(), session.username(), session.displayName(), session.role());
    }
}
