package com.medpath.lis.auth.model.dto;

import com.medpath.lis.auth.domain.model.MedPathUser;

public record StaffResponse(String userId, String username, String displayName, String role, boolean enabled) {
    public static StaffResponse from(MedPathUser user) {
        return new StaffResponse(user.id().toString(), user.username(), user.displayName(), user.role(), user.enabled());
    }
}
