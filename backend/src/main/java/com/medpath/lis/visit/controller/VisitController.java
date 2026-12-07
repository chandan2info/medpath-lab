package com.medpath.lis.visit.controller;

import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import com.medpath.lis.visit.domain.model.Visit;
import com.medpath.lis.visit.domain.model.VisitRegistration;
import com.medpath.lis.visit.model.dto.CreateVisitRequest;
import com.medpath.lis.visit.model.dto.VisitDto;
import com.medpath.lis.visit.service.VisitService;
import com.medpath.lis.patient.repository.PatientRepository;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/visits")
public class VisitController {
    private final VisitService visits;
    private final PatientRepository patients;

    public VisitController(VisitService visits, PatientRepository patients) {
        this.visits = visits;
        this.patients = patients;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PATIENT_REGISTER')")
    public ApiEnvelope<VisitDto> create(@Valid @RequestBody CreateVisitRequest request,
            @RequestHeader("Idempotency-Key") String idempotencyKey) {
        VisitRegistration registration = toRegistration(request);
        return ApiEnvelope.of(toDto(visits.create(registration, idempotencyKey)));
    }

    @GetMapping("/all")
    @PreAuthorize("hasAuthority('PATIENT_READ')")
    public ApiEnvelope<PageResponse<VisitDto>> all() {
        return ApiEnvelope.of(new PageResponse<>(visits.findAll().stream().map(this::toDto).toList(), ""));
    }

    @GetMapping
    @PreAuthorize("hasAuthority('PATIENT_READ')")
    public ApiEnvelope<PageResponse<VisitDto>> search(@RequestParam String patientId) {
        return ApiEnvelope.of(new PageResponse<>(
                visits.findByPatientId(patientId).stream().map(this::toDto).toList(), ""));
    }

    private VisitRegistration toRegistration(CreateVisitRequest request) {
        return new VisitRegistration(request.patientId(), request.visitType(), request.referringDoctor(),
                request.fastingStatus(), request.collectionMethod(), request.clinicalNotes(), request.medications(),
                request.collectionAddress(), request.collectionDate(), request.collectionTime(),
                request.collectionInstructions());
    }

    private VisitDto toDto(Visit visit) {
        return new VisitDto(visit.id(), visit.visitCode(), visit.patientId(), visit.visitType(),
                visit.referringDoctor(), visit.fastingStatus(), visit.collectionMethod(), visit.clinicalNotes(),
                visit.medications(), visit.collectionAddress(), visit.collectionDate(), visit.collectionTime(),
                visit.collectionInstructions(), visit.status(), visit.createdAt(), visit.version(),
                patients.findById(visit.patientId()).map(com.medpath.lis.patient.domain.model.Patient::patientCode).orElse(""));
    }
}
