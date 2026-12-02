package com.medpath.lis.auth.domain.model;

import java.util.UUID;

/** Persisted identity for a local MedPath user. */
public record MedPathUser(UUID id, String username, String displayName, String role,
                          String passwordHash, boolean enabled) {
}
