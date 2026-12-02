package com.medpath.lis.patient.repository;

import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.model.dto.CreatePatientRequest;
import java.util.List;
import java.util.Optional;

/** Persistence port for patient entities. */
public interface PatientRepository {
    Patient create(CreatePatientRequest request);
    Patient create(CreatePatientRequest request, String idempotencyKey);
    List<Patient> findAll();
    Optional<Patient> findById(String id);
    Optional<Patient> update(String id, CreatePatientRequest request, long expectedVersion);
}
