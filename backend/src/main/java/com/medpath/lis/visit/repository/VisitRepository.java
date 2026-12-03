package com.medpath.lis.visit.repository;

import com.medpath.lis.visit.domain.model.Visit;
import com.medpath.lis.visit.domain.model.VisitRegistration;
import java.util.List;
import java.util.Optional;

/** Persistence port for patient visit entities. */
public interface VisitRepository {
    Visit create(VisitRegistration request);
    Visit create(VisitRegistration request, String idempotencyKey);
    List<Visit> findByPatientId(String patientId);
    List<Visit> findAll();
    Optional<Visit> findById(String id);
}
