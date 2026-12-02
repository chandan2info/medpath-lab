package com.medpath.lis.visit.repository;

import com.medpath.lis.visit.domain.model.Visit;
import com.medpath.lis.visit.model.dto.CreateVisitRequest;
import java.util.List;
import java.util.Optional;

/** Persistence port for patient visit entities. */
public interface VisitRepository {
    Visit create(CreateVisitRequest request);
    Visit create(CreateVisitRequest request, String idempotencyKey);
    List<Visit> findByPatientId(String patientId);
    Optional<Visit> findById(String id);
}
