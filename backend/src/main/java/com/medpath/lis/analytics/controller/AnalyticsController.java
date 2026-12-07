package com.medpath.lis.analytics.controller;

import com.medpath.lis.analytics.model.dto.AnalyticsSummaryDto;
import com.medpath.lis.analytics.service.AnalyticsService;
import com.medpath.lis.common.response.ApiEnvelope;
import jakarta.validation.constraints.NotNull;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/v1/analytics")
public class AnalyticsController {
    private final AnalyticsService analytics;
    public AnalyticsController(AnalyticsService analytics) { this.analytics = analytics; }

    @GetMapping("/summary")
    @PreAuthorize("hasAuthority('ANALYTICS_READ')")
    public ApiEnvelope<AnalyticsSummaryDto> summary(
            @RequestParam @NotNull @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @NotNull @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "all") String department) {
        return ApiEnvelope.of(analytics.summarize(from, to, department));
    }
}
