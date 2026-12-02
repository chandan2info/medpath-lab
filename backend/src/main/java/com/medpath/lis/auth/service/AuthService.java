package com.medpath.lis.auth.service;

import com.medpath.lis.auth.domain.model.MedPathUser;

public interface AuthService {
    record AuthSession(String accessToken, String tokenType, long expiresInSeconds,
                       String userId, String username, String displayName, String role) {}
    record UserProfile(String userId, String username, String displayName, String role) {}

    boolean isInitialSetupRequired();
    AuthSession setupInitialAdministrator(String username, String displayName, String rawPassword);
    AuthSession login(String username, String rawPassword);
    void logout(String accessToken, MedPathUser user);
    UserProfile currentUser(MedPathUser user);
}
