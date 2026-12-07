package com.medpath.lis.result.controller;

import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.domain.model.ResultValue;
import com.medpath.lis.result.model.dto.*;
import com.medpath.lis.result.service.ResultService;
import com.medpath.lis.specimen.service.SpecimenService;
import com.medpath.lis.patient.service.PatientService;
import com.medpath.lis.order.service.OrderService;
import com.medpath.lis.result.service.CriticalNotificationService;
import com.medpath.lis.common.util.ActorDisplayName;
import com.medpath.lis.result.domain.model.CriticalNotification;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/v1")
public class ResultController {
    private final ResultService results;
    private final CriticalNotificationService notifications;
    private final SpecimenService specimens;
    private final PatientService patients;
    private final OrderService orders;
    public ResultController(ResultService results, CriticalNotificationService notifications,
                            SpecimenService specimens, PatientService patients, OrderService orders) {
        this.results = results; this.notifications = notifications; this.specimens = specimens;
        this.patients = patients; this.orders = orders;
    }

    @GetMapping("/results")
    @PreAuthorize("hasAuthority('RESULT_READ')")
    public ApiEnvelope<PageResponse<ResultSetDto>> list() {
        return ApiEnvelope.of(new PageResponse<>(results.list().stream().map(this::toDto).toList(), ""));
    }

    @GetMapping("/results/workspaces/{specimenId}")
    @PreAuthorize("hasAuthority('RESULT_READ')")
    public ApiEnvelope<ResultSetDto> workspace(@PathVariable String specimenId) {
        return ApiEnvelope.of(toDto(results.workspace(specimenId)));
    }

    @PutMapping("/results/workspaces/{specimenId}/draft")
    @PreAuthorize("hasAuthority('RESULT_ENTER')")
    public ApiEnvelope<ResultSetDto> saveDraft(@PathVariable String specimenId,
            @Valid @RequestBody SaveResultDraftRequest request,
            @RequestHeader(value="If-Match", required=false) String ifMatch) {
        return ApiEnvelope.of(toDto(results.saveDraft(specimenId,
                request.values().stream().map(ResultValueDto::toDomain).toList(),
                parseOptionalVersion(ifMatch), actor())));
    }

    @PostMapping("/results/{resultSetId}/submit")
    @PreAuthorize("hasAuthority('RESULT_ENTER')")
    public ApiEnvelope<ResultSetDto> submit(@PathVariable String resultSetId,
            @RequestHeader("If-Match") String ifMatch, @RequestHeader("Idempotency-Key") String key) {
        LabResultSet submitted = results.submit(resultSetId, parseVersion(ifMatch), key, actor());
        specimens.findById(submitted.specimenId()).ifPresent(specimen -> {
            String status = specimen.status();
            if (com.medpath.lis.specimen.domain.model.SpecimenStatus.PROCESSING.value().equals(status)
                    || com.medpath.lis.specimen.domain.model.SpecimenStatus.CORRECTION_REQUIRED.value().equals(status)) {
                specimens.transition(specimen.id(), "results-entered", specimen.version(),
                        "result-submit:" + key, "");
            }
        });
        return ApiEnvelope.of(toDto(submitted));
    }

    @GetMapping("/validation/queue")
    @PreAuthorize("hasAuthority('RESULT_VALIDATE')")
    public ApiEnvelope<PageResponse<ResultSetDto>> queue() {
        return ApiEnvelope.of(new PageResponse<>(results.validationQueue().stream().map(this::toDto).toList(), ""));
    }

    @GetMapping("/validation/{resultSetId}/review")
    @PreAuthorize("hasAuthority('RESULT_VALIDATE')")
    public ApiEnvelope<ResultSetDto> review(@PathVariable String resultSetId) {
        return ApiEnvelope.of(toDto(results.review(resultSetId)));
    }

    @PostMapping("/validation/{resultSetId}/{decision:approve|return}")
    @PreAuthorize("hasAuthority('RESULT_VALIDATE')")
    public ApiEnvelope<ResultSetDto> decide(@PathVariable String resultSetId, @PathVariable String decision,
            @Valid @RequestBody ReviewDecisionRequest request, @RequestHeader("If-Match") String ifMatch,
            @RequestHeader("Idempotency-Key") String key) {
        LabResultSet decided = results.decide(resultSetId, decision, parseVersion(ifMatch),
                request.note(), key, actor());
        if ("return".equalsIgnoreCase(decision)) {
            specimens.findById(decided.specimenId()).ifPresent(specimen -> {
                if (!com.medpath.lis.specimen.domain.model.SpecimenStatus.CORRECTION_REQUIRED.value().equals(specimen.status())) {
                    specimens.transition(specimen.id(), "return-for-correction", specimen.version(),
                            "result-return:" + key, request.note());
                }
            });
        }
        return ApiEnvelope.of(toDto(decided));
    }

    @PostMapping("/validation/{resultSetId}/reopen")
    @PreAuthorize("hasAuthority('RESULT_VALIDATE')")
    public ApiEnvelope<ResultSetDto> reopen(@PathVariable String resultSetId,
            @Valid @RequestBody ReviewDecisionRequest request, @RequestHeader("If-Match") String ifMatch,
            @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(toDto(results.reopen(resultSetId, parseVersion(ifMatch),
                request.note(), key, actor())));
    }

    @GetMapping("/results/values/{valueId}/history")
    @PreAuthorize("hasAuthority('RESULT_READ')")
    public ApiEnvelope<PageResponse<com.medpath.lis.result.domain.model.ResultValueHistory>> history(@PathVariable String valueId) {
        return ApiEnvelope.of(new PageResponse<>(results.valueHistory(valueId), ""));
    }

    @GetMapping("/results/{resultSetId}/critical-values")
    @PreAuthorize("hasAuthority('RESULT_READ')")
    public ApiEnvelope<CriticalValuesResponse> criticalValues(@PathVariable String resultSetId) {
        return ApiEnvelope.of(new CriticalValuesResponse(results.criticalValues(resultSetId).stream().map(ResultValueDto::from).toList(), notifications.notificationState(resultSetId)));
    }


    @PostMapping("/results/{resultSetId}/critical-notifications")
    @PreAuthorize("hasAuthority('RESULT_ENTER')")
    public ApiEnvelope<CriticalNotification> confirmCriticalNotification(@PathVariable String resultSetId,
            @Valid @RequestBody CriticalNotificationRequest request, @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(notifications.confirmPhoneCall(resultSetId, request.recipient(), request.notes(),
                request.confirmed(), key, actor()));
    }

    public record CriticalNotificationRequest(@NotBlank String recipient, String notes, boolean confirmed) {}
    private ResultSetDto toDto(LabResultSet result) {
        var specimen = specimens.findById(result.specimenId()).orElse(null);
        if (specimen == null) return ResultSetDto.from(result);
        var patient = patients.findById(specimen.patientId()).orElse(null);
        var order = orders.findById(specimen.orderId()).orElse(null);
        return new ResultSetDto(result.id(), result.specimenId(), result.revision(), result.status(), result.version(),
                result.values().stream().map(ResultValueDto::from).toList(), result.createdAt(), result.updatedAt(),
                result.submittedAt(), result.reviewedAt(), result.reviewedBy(), result.reviewNote(),
                specimen.accessionNumber(), order == null ? "" : order.orderCode(),
                patient == null ? "" : patient.patientCode(),
                patient == null ? specimen.patientName() : (patient.givenName() + " " + patient.familyName()).trim());
    }
    private String actor() {
        return ActorDisplayName.from(SecurityContextHolder.getContext().getAuthentication());
    }
    private long parseVersion(String value) {
        Long version=parseOptionalVersion(value);
        if(version==null)throw new IllegalArgumentException("If-Match version is required.");
        return version;
    }
    private Long parseOptionalVersion(String value) {
        if(value==null||value.isBlank())return null;
        try{return Long.parseLong(value.replace("\"","").trim());}
        catch(NumberFormatException ex){throw new IllegalArgumentException("Invalid If-Match version.");}
    }
    public record CriticalValuesResponse(List<ResultValueDto> values,String notificationState){}
}
