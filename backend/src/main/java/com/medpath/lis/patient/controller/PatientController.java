package com.medpath.lis.patient.controller;

import com.medpath.lis.patient.model.*;
import com.medpath.lis.patient.repository.ExcelPatientRepository;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/patients")
public class PatientController {
    private final ExcelPatientRepository patients;
    public PatientController(ExcelPatientRepository patients) { this.patients = patients; }

    @GetMapping
    @PreAuthorize("hasAuthority('PATIENT_READ')")
    public ApiEnvelope<Map<String, Object>> search(@RequestParam(defaultValue = "") String query,
                                                    @RequestParam(defaultValue = "20") int limit) {
        String q = query.trim().toLowerCase();
        List<PatientDto> found = patients.findAll().stream().filter(p ->
                q.isBlank() || p.patientCode().toLowerCase().contains(q) ||
                p.givenName().toLowerCase().contains(q) || p.familyName().toLowerCase().contains(q) ||
                p.mobile().contains(q)).limit(Math.max(1, Math.min(limit, 100))).toList();
        return ApiEnvelope.of(Map.of("items", found, "nextCursor", ""));
    }

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('PATIENT_READ')")
    public ApiEnvelope<PatientDto> get(@PathVariable String id) {
        return ApiEnvelope.of(patients.findById(id).orElseThrow(() -> new PatientNotFoundException()));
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
