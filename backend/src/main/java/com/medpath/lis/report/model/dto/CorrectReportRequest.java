package com.medpath.lis.report.model.dto;

import jakarta.validation.constraints.NotBlank;

public record CorrectReportRequest(@NotBlank String reason, @NotBlank String templateVersion) {}
