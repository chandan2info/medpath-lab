package com.medpath.lis.result.controller;

import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.domain.model.ResultValue;
import com.medpath.lis.result.model.dto.*;
import com.medpath.lis.result.service.ResultService;
import com.medpath.lis.result.service.CriticalNotificationService;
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
    public ResultController(ResultService results, CriticalNotificationService notifications) { this.results = results; this.notifications = notifications; }

    @GetMapping("/results")
    @PreAuthorize("hasAuthority('RESULT_READ')")
    public ApiEnvelope<PageResponse<ResultSetDto>> list() {
        return ApiEnvelope.of(new PageResponse<>(results.list().stream().map(ResultSetDto::from).toList(), ""));
    }

    @GetMapping("/results/workspaces/{specimenId}")
    @PreAuthorize("hasAuthority('RESULT_READ')")
    public ApiEnvelope<ResultSetDto> workspace(@PathVariable String specimenId) {
        return ApiEnvelope.of(ResultSetDto.from(results.workspace(specimenId)));
    }

    @PutMapping("/results/workspaces/{specimenId}/draft")
    @PreAuthorize("hasAuthority('RESULT_ENTER')")
    public ApiEnvelope<ResultSetDto> saveDraft(@PathVariable String specimenId,
            @Valid @RequestBody SaveResultDraftRequest request,
            @RequestHeader(value="If-Match", required=false) String ifMatch) {
        return ApiEnvelope.of(ResultSetDto.from(results.saveDraft(specimenId,
                request.values().stream().map(ResultValueDto::toDomain).toList(),
                parseOptionalVersion(ifMatch), actor())));
    }

    @PostMapping("/results/{resultSetId}/submit")
    @PreAuthorize("hasAuthority('RESULT_ENTER')")
    public ApiEnvelope<ResultSetDto> submit(@PathVariable String resultSetId,
            @RequestHeader("If-Match") String ifMatch, @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(ResultSetDto.from(results.submit(resultSetId, parseVersion(ifMatch), key, actor())));
    }

    @GetMapping("/validation/queue")
    @PreAuthorize("hasAuthority('RESULT_VALIDATE')")
    public ApiEnvelope<PageResponse<ResultSetDto>> queue() {
        return ApiEnvelope.of(new PageResponse<>(results.validationQueue().stream().map(ResultSetDto::from).toList(), ""));
    }

    @GetMapping("/validation/{resultSetId}/review")
    @PreAuthorize("hasAuthority('RESULT_VALIDATE')")
    public ApiEnvelope<ResultSetDto> review(@PathVariable String resultSetId) {
        return ApiEnvelope.of(ResultSetDto.from(results.review(resultSetId)));
    }

    @PostMapping("/validation/{resultSetId}/{decision:approve|return}")
    @PreAuthorize("hasAuthority('RESULT_VALIDATE')")
    public ApiEnvelope<ResultSetDto> decide(@PathVariable String resultSetId, @PathVariable String decision,
            @Valid @RequestBody ReviewDecisionRequest request, @RequestHeader("If-Match") String ifMatch,
            @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(ResultSetDto.from(results.decide(resultSetId, decision, parseVersion(ifMatch),
                request.note(), key, actor())));
    }

    @PostMapping("/validation/{resultSetId}/reopen")
    @PreAuthorize("hasAuthority('RESULT_VALIDATE')")
    public ApiEnvelope<ResultSetDto> reopen(@PathVariable String resultSetId,
            @Valid @RequestBody ReviewDecisionRequest request, @RequestHeader("If-Match") String ifMatch,
            @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(ResultSetDto.from(results.reopen(resultSetId, parseVersion(ifMatch),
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
    private String actor() {
        var authentication=SecurityContextHolder.getContext().getAuthentication();
        return authentication==null?"local-operator":authentication.getName();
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
