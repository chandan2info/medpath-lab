package com.medpath.lis.auth.service;

import com.medpath.lis.auth.domain.model.MedPathUser;
import java.util.List;

public interface AuthService {
    record AuthSession(String accessToken, String tokenType, long expiresInSeconds,
                       String userId, String staffCode, String username, String displayName, String role) {
        public AuthSession(String accessToken, String tokenType, long expiresInSeconds,
                           String userId, String username, String displayName, String role) {
            this(accessToken, tokenType, expiresInSeconds, userId, "", username, displayName, role);
        }
    }
    record UserProfile(String userId, String staffCode, String username, String displayName,
                       String role, List<String> permissions) {
        public UserProfile(String userId, String username, String displayName, String role, List<String> permissions) {
            this(userId, "", username, displayName, role, permissions);
        }
    }

    boolean isInitialSetupRequired();
    AuthSession setupInitialAdministrator(String username, String displayName, String rawPassword);
    AuthSession login(String username, String rawPassword);
    void logout(String accessToken, MedPathUser user);
    UserProfile currentUser(MedPathUser user);
}
