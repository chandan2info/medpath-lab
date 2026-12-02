package com.medpath.lis.auth.service;

import com.medpath.lis.auth.domain.model.MedPathUser;

import java.util.List;
import java.util.UUID;

public interface StaffService {
    List<MedPathUser> findAll();
    MedPathUser create(String username, String displayName, String password, String role);
    MedPathUser updateRole(UUID userId, String role, MedPathUser actor);
    MedPathUser updateStatus(UUID userId, boolean enabled, MedPathUser actor);
    void resetPassword(UUID userId, String password, MedPathUser actor);
}
