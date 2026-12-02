package com.medpath.lis.patient.repository;

import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.domain.model.PatientRegistration;
import java.util.List;
import java.util.Optional;

/** Persistence port for patient entities. */
public interface PatientRepository {
    Patient create(PatientRegistration request);
    Patient create(PatientRegistration request, String idempotencyKey);
    List<Patient> findAll();
    Optional<Patient> findById(String id);
    Optional<Patient> update(String id, PatientRegistration request, long expectedVersion);
}
