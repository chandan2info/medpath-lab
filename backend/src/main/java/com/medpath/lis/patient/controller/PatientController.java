package com.medpath.lis.patient.controller;

import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.domain.model.PatientRegistration;
import com.medpath.lis.patient.model.dto.CreatePatientRequest;
import com.medpath.lis.patient.model.dto.PatientDto;
import com.medpath.lis.patient.service.PatientService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/patients")
public class PatientController {
    private final PatientService patients;

    public PatientController(PatientService patients) {
        this.patients = patients;
    }

    @GetMapping
    @PreAuthorize("hasAuthority('PATIENT_READ')")
    public ApiEnvelope<PageResponse<PatientDto>> search(@RequestParam(defaultValue = "") String query,
                                                         @RequestParam(defaultValue = "20") int limit) {
        return ApiEnvelope.of(new PageResponse<>(
                patients.search(query, limit).stream().map(this::toDto).toList(), ""));
    }

    @GetMapping("/duplicate-candidates")
    @PreAuthorize("hasAuthority('PATIENT_READ')")
    public ApiEnvelope<java.util.List<PatientDto>> duplicateCandidates(
            @RequestParam String givenName,
            @RequestParam String familyName,
            @RequestParam(required = false, defaultValue = "") String dateOfBirth,
            @RequestParam(required = false, defaultValue = "") String administrativeSex,
            @RequestParam(required = false, defaultValue = "") String excludePatientId) {
        return ApiEnvelope.of(patients.findDuplicateCandidates(givenName, familyName, dateOfBirth,
                administrativeSex, excludePatientId).stream().map(this::toDto).toList());
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('PATIENT_READ')")
    public ApiEnvelope<PatientDto> get(@PathVariable String id) {
        return ApiEnvelope.of(toDto(patients.findById(id).orElseThrow(PatientNotFoundException::new)));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PATIENT_REGISTER')")
    public ApiEnvelope<PatientDto> create(@Valid @RequestBody CreatePatientRequest request,
            @RequestHeader("Idempotency-Key") String idempotencyKey) {
        return ApiEnvelope.of(toDto(patients.create(toRegistration(request), idempotencyKey)));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAuthority('PATIENT_UPDATE')")
    public ApiEnvelope<PatientDto> update(@PathVariable String id,
            @Valid @RequestBody CreatePatientRequest request,
            @RequestHeader(value = "If-Match") String ifMatch) {
        long version = parseVersion(ifMatch);
        Patient updated = patients.update(id, toRegistration(request), version)
                .orElseThrow(PatientNotFoundException::new);
        return ApiEnvelope.of(toDto(updated));
    }

    private PatientRegistration toRegistration(CreatePatientRequest request) {
        return new PatientRegistration(request.givenName(), request.familyName(), request.dateOfBirth(),
                request.administrativeSex(), request.mobile(), request.email(), request.bloodGroup(), request.address());
    }

    private PatientDto toDto(Patient patient) {
        return new PatientDto(patient.id(), patient.patientCode(), patient.givenName(), patient.familyName(),
                patient.dateOfBirth(), patient.administrativeSex(), patient.mobile(), patient.email(),
                patient.bloodGroup(), patient.address(), patient.version());
    }

    private long parseVersion(String value) {
        if (value == null || value.isBlank()) throw new IllegalArgumentException("If-Match version is required.");
        try { return Long.parseLong(value.replace("\"", "").trim()); }
        catch (NumberFormatException ex) { throw new IllegalArgumentException("Invalid If-Match version."); }
    }

    static class PatientNotFoundException extends com.medpath.lis.common.exception.ResourceNotFoundException {
        PatientNotFoundException() {
            super("The patient does not exist.");
        }
    }
}
