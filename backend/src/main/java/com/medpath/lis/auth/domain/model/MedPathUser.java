package com.medpath.lis.auth.domain.model;

import java.util.UUID;

/** Persisted identity for a local MedPath user. UUID is internal; staffCode is the readable identifier. */
public record MedPathUser(UUID id, String staffCode, String username, String displayName, String role,
                          String passwordHash, boolean enabled) {
    /** Compatibility constructor for existing call sites and legacy serialized user records. */
    public MedPathUser(UUID id, String username, String displayName, String role,
                       String passwordHash, boolean enabled) {
        this(id, null, username, displayName, role, passwordHash, enabled);
    }
}
