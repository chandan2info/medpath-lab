package com.medpath.lis.patient.repository;

import com.medpath.lis.patient.model.dto.CreatePatientRequest;
import com.medpath.lis.patient.model.dto.PatientDto;
import java.util.List;
import java.util.Optional;

/** Persistence port for patient records. */
public interface PatientRepository {
    PatientDto create(CreatePatientRequest request);
    PatientDto create(CreatePatientRequest request, String idempotencyKey);
    List<PatientDto> findAll();
    Optional<PatientDto> findById(String id);
    Optional<PatientDto> update(String id, CreatePatientRequest request, long expectedVersion);
}
