package com.medpath.lis.settings.model.dto;

import jakarta.validation.constraints.NotNull;

public record OperatingModeRequest(@NotNull Boolean multiStaffEnabled) {}
