package com.medpath.lis.patient.service.impl;

import com.medpath.lis.patient.model.CreatePatientRequest;
import com.medpath.lis.patient.model.PatientDto;
import com.medpath.lis.patient.repository.PatientRepository;
import com.medpath.lis.patient.service.PatientService;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Optional;

@Service
public class PatientServiceImpl implements PatientService {
    private final PatientRepository patients;

    public PatientServiceImpl(PatientRepository patients) {
        this.patients = patients;
    }

    @Override
    public List<PatientDto> search(String query, int limit) {
        String normalized = query == null ? "" : query.trim().toLowerCase();
        return patients.findAll().stream()
                .filter(patient -> normalized.isBlank()
                        || patient.patientCode().toLowerCase().contains(normalized)
                        || patient.givenName().toLowerCase().contains(normalized)
                        || patient.familyName().toLowerCase().contains(normalized)
                        || patient.mobile().contains(normalized))
                .limit(Math.max(1, Math.min(limit, 100)))
                .toList();
    }

    @Override
    public Optional<PatientDto> findById(String id) {
        return patients.findById(id);
    }

    @Override
    public PatientDto create(CreatePatientRequest request, String idempotencyKey) {
        return patients.create(request, idempotencyKey);
    }

    @Override
    public Optional<PatientDto> update(String id, CreatePatientRequest request, long expectedVersion) {
        return patients.update(id, request, expectedVersion);
    }
}
