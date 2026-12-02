package com.medpath.lis.auth;

import java.util.UUID;

public record MedPathUser(
        UUID id,
        String username,
        String displayName,
        String role,
        String passwordHash,
        boolean enabled
) {
}
