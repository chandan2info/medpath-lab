package com.medpath.lis.common.util;

import com.medpath.lis.auth.domain.model.MedPathUser;
import org.springframework.security.core.Authentication;

/** Resolves a safe operator label; never serializes the internal user principal. */
public final class ActorDisplayName {
    private ActorDisplayName() {}

    public static String from(Authentication authentication) {
        if (authentication == null) return "Local operator";
        Object principal = authentication.getPrincipal();
        if (principal instanceof MedPathUser user) {
            String displayName = user.displayName() == null || user.displayName().isBlank()
                    ? user.username() : user.displayName();
            if (user.staffCode() == null || user.staffCode().isBlank()) {
                return user.username() == null || user.username().isBlank() ? displayName : user.username();
            }
            return displayName + " (" + user.staffCode() + ")";
        }
        String name = authentication.getName();
        if (name == null || name.isBlank() || name.startsWith("MedPathUser[")) {
            return "Authorized operator";
        }
        return name;
    }
}
