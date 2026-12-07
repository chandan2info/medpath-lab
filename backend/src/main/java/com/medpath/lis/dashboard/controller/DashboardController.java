package com.medpath.lis.dashboard.controller;

import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import com.medpath.lis.dashboard.domain.model.DashboardAlert;
import com.medpath.lis.dashboard.repository.DashboardAlertRepository;
import com.medpath.lis.report.constants.ReportConstants;
import com.medpath.lis.common.util.ActorDisplayName;
import com.medpath.lis.report.service.ReportService;
import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.domain.model.ResultValue;
import com.medpath.lis.result.service.ResultService;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.domain.model.SpecimenStatus;
import com.medpath.lis.specimen.service.SpecimenService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.time.Instant;
import org.springframework.security.core.context.SecurityContextHolder;

@RestController
@RequestMapping("/api/v1")
public class DashboardController {
    private final SpecimenService specimens;
    private final ResultService results;
    private final ReportService reports;
    private final DashboardAlertRepository alertRepository;

    public DashboardController(SpecimenService specimens, ResultService results, ReportService reports,
            DashboardAlertRepository alertRepository) {
        this.specimens = specimens;
        this.results = results;
        this.reports = reports;
        this.alertRepository = alertRepository;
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
        List<AlertDto> current = results.list().stream()
                .flatMap(result -> criticalAlerts(result).stream())
                .toList();
        for (AlertDto alert : current) {
            alertRepository.save(new DashboardAlert(alert.id(), alert.type(), alert.severity(), alert.title(),
                    alert.createdAt(), alert.resourceId(), "open", "", "", "", ""));
        }
        List<AlertDto> all = alertRepository.findAll().stream()
                .sorted(Comparator.comparing(DashboardAlert::createdAt,
                        Comparator.nullsLast(Comparator.reverseOrder())))
                .map(this::toDto).toList();
        int from = Math.min(offset, all.size());
        int to = Math.min(from + limit, all.size());
        String nextCursor = to < all.size() ? Integer.toString(to) : "";
        return ApiEnvelope.of(new PageResponse<>(all.subList(from, to), nextCursor));
    }

    @PostMapping("/alerts/{alertId}/acknowledgements")
    @PreAuthorize("hasAuthority('RESULT_ENTER')")
    public ApiEnvelope<AlertDto> acknowledgeAlert(
            @PathVariable String alertId,
            @RequestBody(required = false) AcknowledgeAlertRequest request,
            @RequestHeader("Idempotency-Key") String idempotencyKey) {
        if (idempotencyKey == null || idempotencyKey.isBlank()) {
            throw new IllegalArgumentException("Idempotency-Key is required.");
        }
        String actor = ActorDisplayName.from(SecurityContextHolder.getContext().getAuthentication());
        DashboardAlert updated = alertRepository.acknowledge(alertId, Instant.now().toString(), actor,
                request == null ? "" : request.note(), idempotencyKey);
        return ApiEnvelope.of(toDto(updated));
    }

    private AlertDto toDto(DashboardAlert alert) {
        return new AlertDto(alert.id(), alert.type(), alert.severity(), alert.title(), alert.createdAt(),
                alert.resourceId(), alert.status());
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
                result.updatedAt(), result.id(), "open"));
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
    public record AlertDto(String id, String type, String severity, String title, String createdAt, String resourceId, String status) {}
    public record AcknowledgeAlertRequest(String note) {}
}
