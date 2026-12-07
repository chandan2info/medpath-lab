package com.medpath.lis.auth.model.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateStaffRequest(
        @NotBlank @Size(min = 3, max = 40) String username,
        @NotBlank @Size(min = 2, max = 80) String displayName,
        @NotBlank @Size(min = 12, max = 128) String password,
        @NotBlank String role
) {}
