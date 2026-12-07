package com.medpath.lis.auth.model.dto;

import com.medpath.lis.auth.domain.model.MedPathUser;

/** Staff projection: userId is retained for internal API operations; staffCode is the operator-facing identifier. */
public record StaffResponse(String userId, String staffCode, String username, String displayName, String role, boolean enabled) {
    public static StaffResponse from(MedPathUser user) {
        return new StaffResponse(user.id().toString(), user.staffCode(), user.username(), user.displayName(), user.role(), user.enabled());
    }
}
