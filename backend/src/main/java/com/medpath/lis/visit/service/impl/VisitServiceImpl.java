package com.medpath.lis.visit.service.impl;

import com.medpath.lis.visit.domain.model.Visit;
import com.medpath.lis.visit.domain.model.VisitRegistration;
import com.medpath.lis.visit.repository.VisitRepository;
import com.medpath.lis.visit.service.VisitService;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class VisitServiceImpl implements VisitService {
    private final VisitRepository repository;

    public VisitServiceImpl(VisitRepository repository) {
        this.repository = repository;
    }

    @Override
    public Visit create(VisitRegistration request, String key) {
        return repository.create(request, key);
    }

    @Override
    public List<Visit> findByPatientId(String patientId) {
        return repository.findByPatientId(patientId);
    }

    @Override
    public List<Visit> findAll() {
        return repository.findAll();
    }
}
