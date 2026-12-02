package com.medpath.lis.visit.controller;

import com.medpath.lis.common.api.ApiEnvelope;
import com.medpath.lis.visit.model.dto.CreateVisitRequest;
import com.medpath.lis.visit.model.dto.VisitDto;
import com.medpath.lis.visit.service.VisitService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/visits")
public class VisitController {
    private final VisitService visits;

    public VisitController(VisitService visits) { this.visits = visits; }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('PATIENT_REGISTER')")
    public ApiEnvelope<VisitDto> create(@Valid @RequestBody CreateVisitRequest request,
            @RequestHeader("Idempotency-Key") String idempotencyKey) {
        return ApiEnvelope.of(visits.create(request, idempotencyKey));
    }

    @GetMapping
    @PreAuthorize("hasAuthority('PATIENT_READ')")
    public ApiEnvelope<Map<String, Object>> search(@RequestParam String patientId) {
        List<VisitDto> found = visits.findByPatientId(patientId);
        return ApiEnvelope.of(Map.of("items", found, "nextCursor", ""));
    }
}
