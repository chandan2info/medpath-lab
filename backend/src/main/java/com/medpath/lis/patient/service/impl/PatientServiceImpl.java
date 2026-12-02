package com.medpath.lis.patient.service.impl;

import com.medpath.lis.patient.model.dto.CreatePatientRequest;
import com.medpath.lis.patient.model.dto.PatientDto;
import com.medpath.lis.patient.repository.PatientRepository;
import com.medpath.lis.patient.service.PatientService;
import org.springframework.stereotype.Service;
import java.util.List;
import java.util.Optional;

@Service
public class PatientServiceImpl implements PatientService {
    private final PatientRepository repository;
    public PatientServiceImpl(PatientRepository repository) { this.repository = repository; }

    @Override
    public List<PatientDto> search(String query, int limit) {
        String q = query == null ? "" : query.trim().toLowerCase();
        return repository.findAll().stream()
                .filter(p -> q.isBlank() || p.patientCode().toLowerCase().contains(q)
                        || p.givenName().toLowerCase().contains(q) || p.familyName().toLowerCase().contains(q)
                        || p.mobile().contains(q))
                .limit(Math.max(1, Math.min(limit, 100))).toList();
    }

    @Override public Optional<PatientDto> findById(String id) { return repository.findById(id); }
    @Override public PatientDto create(CreatePatientRequest request, String key) { return repository.create(request, key); }
    @Override public Optional<PatientDto> update(String id, CreatePatientRequest request, long version) {
        return repository.update(id, request, version);
    }
}
