package com.medpath.lis.report.model.dto;

import jakarta.validation.constraints.NotBlank;

public record DispatchReportRequest(@NotBlank String channel, String recipientRef) {}
