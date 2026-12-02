package com.medpath.lis.auth.model.dto;

import com.medpath.lis.auth.service.AuthService;

public record UserProfileResponse(String userId, String username, String displayName, String role) {
    public static UserProfileResponse from(AuthService.UserProfile profile) {
        return new UserProfileResponse(profile.userId(), profile.username(), profile.displayName(), profile.role());
    }
}
