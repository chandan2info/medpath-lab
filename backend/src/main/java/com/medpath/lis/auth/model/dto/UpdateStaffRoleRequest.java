package com.medpath.lis.auth.model.dto;

import jakarta.validation.constraints.NotBlank;

public record UpdateStaffRoleRequest(@NotBlank String role) {}
