package com.medpath.lis.report.model.dto;

import jakarta.validation.constraints.NotBlank;

public record GenerateReportRequest(@NotBlank String resultSetId, @NotBlank String templateVersion) {}
