package com.medpath.lis.auth.model.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record ResetStaffPasswordRequest(@NotBlank @Size(min = 12, max = 128) String password) {}
