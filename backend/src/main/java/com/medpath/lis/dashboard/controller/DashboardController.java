package com.medpath.lis.dashboard.controller;

import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import com.medpath.lis.report.constants.ReportConstants;
import com.medpath.lis.report.service.ReportService;
import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.domain.model.ResultValue;
import com.medpath.lis.result.service.ResultService;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.domain.model.SpecimenStatus;
import com.medpath.lis.specimen.service.SpecimenService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Comparator;
import java.util.List;
import java.util.Locale;

@RestController
@RequestMapping("/api/v1")
public class DashboardController {
    private final SpecimenService specimens;
    private final ResultService results;
    private final ReportService reports;

    public DashboardController(SpecimenService specimens, ResultService results, ReportService reports) {
        this.specimens = specimens;
        this.results = results;
        this.reports = reports;
    }

    @GetMapping("/worklists/summary")
    @PreAuthorize("hasAuthority('SAMPLE_READ')")
    public ApiEnvelope<DashboardSummary> summary() {
        List<Specimen> specimenQueue = specimens.queue(null, null, null);
        long pendingSpecimens = specimenQueue.stream()
                .filter(specimen -> SpecimenStatus.COLLECTED.value().equals(specimen.status())
                        || SpecimenStatus.RECEIVED.value().equals(specimen.status())
                        || SpecimenStatus.PROCESSING.value().equals(specimen.status()))
                .count();
        int awaitingReview = results.validationQueue().size();
        int reportsReady = reports.list(ReportConstants.GENERATED, null).size();
        return ApiEnvelope.of(new DashboardSummary(pendingSpecimens, awaitingReview, reportsReady));
    }

    @GetMapping("/alerts")
    @PreAuthorize("hasAuthority('RESULT_READ')")
    public ApiEnvelope<PageResponse<AlertDto>> alerts(
            @RequestParam(required = false) String cursor,
            @RequestParam(defaultValue = "20") int limit) {
        if (limit < 1 || limit > 100) {
            throw new IllegalArgumentException("Alert limit must be between 1 and 100.");
        }
        int offset = parseCursor(cursor);
        List<AlertDto> all = results.list().stream()
                .flatMap(result -> criticalAlerts(result).stream())
                .sorted(Comparator.comparing(AlertDto::createdAt,
                        Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
        int from = Math.min(offset, all.size());
        int to = Math.min(from + limit, all.size());
        String nextCursor = to < all.size() ? Integer.toString(to) : "";
        return ApiEnvelope.of(new PageResponse<>(all.subList(from, to), nextCursor));
    }

    private List<AlertDto> criticalAlerts(LabResultSet result) {
        List<ResultValue> criticalValues = result.values().stream()
                .filter(value -> value.classification() != null
                        && value.classification().toLowerCase(Locale.ROOT).contains("critical"))
                .toList();
        if (criticalValues.isEmpty()) return List.of();
        String analytes = criticalValues.stream().map(ResultValue::analyteId).distinct()
                .sorted().reduce((left, right) -> left + ", " + right).orElse("critical analyte");
        return List.of(new AlertDto(result.id(), "critical_result", "critical",
                "Critical result requires attention: " + analytes,
                result.updatedAt(), result.id()));
    }

    private int parseCursor(String cursor) {
        if (cursor == null || cursor.isBlank()) return 0;
        try {
            int offset = Integer.parseInt(cursor);
            if (offset < 0) throw new NumberFormatException();
            return offset;
        } catch (NumberFormatException exception) {
            throw new IllegalArgumentException("Alert cursor is invalid.");
        }
    }

    public record DashboardSummary(long pendingSpecimens, int resultsAwaitingReview, int reportsReady) {}
    public record AlertDto(String id, String type, String severity, String title, String createdAt, String resourceId) {}
}
