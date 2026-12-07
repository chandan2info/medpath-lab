package com.medpath.lis.auth.model.dto;

import com.medpath.lis.auth.service.AuthService;
import java.util.List;

/** Current-user projection. userId is internal; staffCode is the readable operator identifier. */
public record UserProfileResponse(String userId, String staffCode, String username, String displayName,
                                  String role, List<String> permissions) {
    public UserProfileResponse(String userId, String username, String displayName,
                               String role, List<String> permissions) {
        this(userId, "", username, displayName, role, permissions);
    }
    public static UserProfileResponse from(AuthService.UserProfile profile) {
        return new UserProfileResponse(profile.userId(), profile.staffCode(), profile.username(),
                profile.displayName(), profile.role(), profile.permissions());
    }
}
