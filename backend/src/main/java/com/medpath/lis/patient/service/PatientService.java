package com.medpath.lis.patient.service;

import com.medpath.lis.patient.model.dto.CreatePatientRequest;
import com.medpath.lis.patient.model.dto.PatientDto;
import java.util.List;
import java.util.Optional;

public interface PatientService {
    List<PatientDto> search(String query, int limit);
    Optional<PatientDto> findById(String id);
    PatientDto create(CreatePatientRequest request, String key);
    Optional<PatientDto> update(String id, CreatePatientRequest request, long version);
}
