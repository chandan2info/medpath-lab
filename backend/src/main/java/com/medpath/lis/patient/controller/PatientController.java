package com.medpath.lis.patient.controller;

import com.medpath.lis.common.api.ApiEnvelope;
import com.medpath.lis.common.api.PageResponse;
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
    public PatientController(PatientService patients) { this.patients = patients; }

    @GetMapping
    @PreAuthorize("hasAuthority('PATIENT_READ')")
    public ApiEnvelope<PageResponse<PatientDto>> search(@RequestParam(defaultValue = "") String query,
                                                         @RequestParam(defaultValue = "20") int limit) {
        return ApiEnvelope.of(new PageResponse<>(patients.search(query, limit), ""));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('PATIENT_READ')")
    public ApiEnvelope<PatientDto> get(@PathVariable String id) {
        return ApiEnvelope.of(patients.findById(id).orElseThrow(PatientNotFoundException::new));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PATIENT_REGISTER')")
    public ApiEnvelope<PatientDto> create(@Valid @RequestBody CreatePatientRequest request,
            @RequestHeader("Idempotency-Key") String idempotencyKey) {
        return ApiEnvelope.of(patients.create(request, idempotencyKey));
    }

    @PatchMapping("/{id}")
    @PreAuthorize("hasAuthority('PATIENT_UPDATE')")
    public ApiEnvelope<PatientDto> update(@PathVariable String id,
            @Valid @RequestBody CreatePatientRequest request,
            @RequestHeader(value = "If-Match") String ifMatch) {
        long version = parseVersion(ifMatch);
        return ApiEnvelope.of(patients.update(id, request, version).orElseThrow(PatientNotFoundException::new));
    }

    private long parseVersion(String value) {
        if (value == null || value.isBlank()) throw new IllegalArgumentException("If-Match version is required.");
        try { return Long.parseLong(value.replace("\"", "").trim()); }
        catch (NumberFormatException ex) { throw new IllegalArgumentException("Invalid If-Match version."); }
    }

    @ResponseStatus(HttpStatus.NOT_FOUND)
    static class PatientNotFoundException extends RuntimeException {}
}
