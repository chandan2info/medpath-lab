package com.medpath.lis.specimen.controller;

import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import com.medpath.lis.specimen.domain.model.ChecklistCompletion;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.domain.model.SpecimenAction;
import com.medpath.lis.specimen.domain.model.SpecimenCollection;
import com.medpath.lis.specimen.domain.model.SpecimenEvent;
import com.medpath.lis.specimen.domain.model.SpecimenLabel;
import com.medpath.lis.specimen.domain.model.SpecimenGroup;
import com.medpath.lis.specimen.model.dto.*;
import com.medpath.lis.specimen.service.SpecimenService;
import com.medpath.lis.order.service.OrderService;
import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.repository.PatientRepository;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/samples")
public class SpecimenController {
    private final SpecimenService specimens;
    private final PatientRepository patients;
    private final OrderService orders;

    public SpecimenController(SpecimenService specimens, PatientRepository patients, OrderService orders) {
        this.specimens = specimens;
        this.patients = patients;
        this.orders = orders;
    }

    @PostMapping("/collections")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('SAMPLE_COLLECT')")
    public ApiEnvelope<List<SpecimenDto>> collect(@Valid @RequestBody CreateCollectionRequest request,
            @RequestHeader("Idempotency-Key") String idempotencyKey) {
        return ApiEnvelope.of(specimens.collect(toDomain(request), idempotencyKey).stream()
                .map(this::toDto).toList());
    }

    @GetMapping("/queue")
    @PreAuthorize("hasAuthority('SAMPLE_READ')")
    public ApiEnvelope<PageResponse<SpecimenDto>> queue(@RequestParam(required = false) String status,
            @RequestParam(required = false) String priority, @RequestParam(required = false) String query) {
        return ApiEnvelope.of(new PageResponse<>(
                specimens.queue(status, priority, query).stream().map(this::toDto).toList(), ""));
    }

    @GetMapping("/{sampleId}")
    @PreAuthorize("hasAuthority('SAMPLE_READ')")
    public ApiEnvelope<SpecimenDto> get(@PathVariable String sampleId) {
        Specimen specimen = specimens.findById(sampleId)
                .orElseThrow(SpecimenService.SpecimenNotFoundException::new);
        return ApiEnvelope.of(toDto(specimen));
    }

    @PostMapping("/{sampleId}/receive")
    @PreAuthorize("hasAuthority('SAMPLE_COLLECT')")
    public ApiEnvelope<SpecimenDto> receive(@PathVariable String sampleId,
            @RequestHeader("If-Match") String ifMatch, @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(toDto(specimens.transition(sampleId, SpecimenAction.RECEIVE.value(),
                parseVersion(ifMatch), key, "")));
    }

    @PostMapping("/{sampleId}/start-processing")
    @PreAuthorize("hasAuthority('SAMPLE_PROCESS')")
    public ApiEnvelope<SpecimenDto> startProcessing(@PathVariable String sampleId,
            @RequestHeader("If-Match") String ifMatch, @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(toDto(specimens.transition(sampleId, SpecimenAction.START_PROCESSING.value(),
                parseVersion(ifMatch), key, "")));
    }

    @PostMapping("/{sampleId}/results-entered")
    @PreAuthorize("hasAuthority('SAMPLE_PROCESS')")
    public ApiEnvelope<SpecimenDto> resultsEntered(@PathVariable String sampleId,
            @RequestHeader("If-Match") String ifMatch, @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(toDto(specimens.transition(sampleId, SpecimenAction.RESULTS_ENTERED.value(),
                parseVersion(ifMatch), key, "")));
    }

    @PostMapping("/{sampleId}/reject")
    @PreAuthorize("hasAuthority('SAMPLE_COLLECT')")
    public ApiEnvelope<SpecimenDto> reject(@PathVariable String sampleId,
            @Valid @RequestBody SpecimenReasonRequest request,
            @RequestHeader("If-Match") String ifMatch, @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(toDto(specimens.transition(sampleId, SpecimenAction.REJECT.value(),
                parseVersion(ifMatch), key, request.reason())));
    }

    @PostMapping("/{sampleId}/recollect")
    @PreAuthorize("hasAuthority('SAMPLE_COLLECT')")
    public ApiEnvelope<SpecimenDto> recollect(@PathVariable String sampleId,
            @Valid @RequestBody SpecimenReasonRequest request, @RequestHeader("Idempotency-Key") String key) {
        Specimen current = specimens.findById(sampleId)
                .orElseThrow(SpecimenService.SpecimenNotFoundException::new);
        return ApiEnvelope.of(toDto(specimens.transition(sampleId, SpecimenAction.RECOLLECT.value(),
                current.version(), key, request.reason())));
    }

    @GetMapping("/{sampleId}/events")
    @PreAuthorize("hasAuthority('SAMPLE_READ')")
    public ApiEnvelope<PageResponse<SpecimenEventDto>> events(@PathVariable String sampleId) {
        return ApiEnvelope.of(new PageResponse<>(
                specimens.events(sampleId).stream().map(this::toDto).toList(), ""));
    }

    @GetMapping("/{sampleId}/labels")
    @PreAuthorize("hasAuthority('SAMPLE_READ')")
    public ApiEnvelope<SpecimenLabelDto> labels(@PathVariable String sampleId) {
        return ApiEnvelope.of(toDto(specimens.label(sampleId)));
    }

    @PostMapping("/{sampleId}/labels/reprints")
    @PreAuthorize("hasAuthority('SAMPLE_COLLECT')")
    public ApiEnvelope<SpecimenLabelDto> reprint(@PathVariable String sampleId,
            @Valid @RequestBody ReprintSpecimenLabelRequest request,
            @RequestHeader("Idempotency-Key") String key) {
        int version = request.labelVersion() == null ? 1 : request.labelVersion();
        String reason = request.reason() == null ? "" : request.reason();
        return ApiEnvelope.of(toDto(specimens.reprintLabel(sampleId, version, reason, key)));
    }

    private SpecimenCollection toDomain(CreateCollectionRequest request) {
        List<ChecklistCompletion> checklist = request.checklist().stream()
                .map(item -> new ChecklistCompletion(item.item(), item.completed())).toList();
        return new SpecimenCollection(request.orderId(), request.collectedAt(), checklist,
                request.notes(), request.collectorName(), request.fastingStatus(), request.collectionSite());
    }

    private SpecimenDto toDto(Specimen specimen) {
        List<SpecimenGroupDto> groups = specimen.specimenGroups().stream()
                .map(group -> new SpecimenGroupDto(group.specimenType(), group.containerType(), group.testIds()))
                .toList();
        String patientCode = patients.findById(specimen.patientId()).map(Patient::patientCode).orElse("");
        return new SpecimenDto(specimen.id(), specimen.accessionNumber(), specimen.barcode(), specimen.orderId(),
                specimen.patientId(), patientCode, specimen.patientName(), specimen.testIds(), specimen.priority(), specimen.status(),
                specimen.collectedAt(), specimen.statusChangedAt(), specimen.collector(), specimen.fastingStatus(),
                specimen.collectionSite(), specimen.notes(), specimen.checklist(), groups, specimen.version(),
                orders.findById(specimen.orderId()).map(com.medpath.lis.order.domain.model.LabOrder::orderCode).orElse(""));
    }

    private SpecimenEventDto toDto(SpecimenEvent event) {
        return new SpecimenEventDto(event.id(), event.type(), event.occurredAt(), event.actorId(), event.reason());
    }

    private SpecimenLabelDto toDto(SpecimenLabel label) {
        return new SpecimenLabelDto(label.barcode(), label.labelVersion(), label.fields());
    }

    private long parseVersion(String value) {
        if (value == null || value.isBlank()) throw new IllegalArgumentException("If-Match version is required.");
        try {
            return Long.parseLong(value.replace("\"", "").trim());
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException("Invalid If-Match version.");
        }
    }
}
