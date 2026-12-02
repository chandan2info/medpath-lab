package com.medpath.lis.specimen.service.impl;

import com.medpath.lis.specimen.domain.model.CollectionPlan;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.domain.model.SpecimenCollection;
import com.medpath.lis.specimen.domain.model.SpecimenEvent;
import com.medpath.lis.specimen.domain.model.SpecimenLabel;
import com.medpath.lis.specimen.repository.SpecimenRepository;
import com.medpath.lis.specimen.service.SpecimenService;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Optional;

@Service
public class SpecimenServiceImpl implements SpecimenService {
    private final SpecimenRepository repository;

    public SpecimenServiceImpl(SpecimenRepository repository) {
        this.repository = repository;
    }

    @Override
    public CollectionPlan collectionPlan(String orderId) {
        return repository.collectionPlan(orderId);
    }

    @Override
    public List<Specimen> collect(SpecimenCollection request, String key) {
        return repository.collect(request, key);
    }

    @Override
    public List<Specimen> queue(String status, String priority, String query) {
        return repository.queue(status, priority, query);
    }

    @Override
    public Optional<Specimen> findById(String id) {
        return repository.findById(id);
    }

    @Override
    public Specimen transition(String id, String action, long version, String key, String reason) {
        return repository.transition(id, action, version, key, reason);
    }

    @Override
    public List<SpecimenEvent> events(String id) {
        return repository.events(id);
    }

    @Override
    public SpecimenLabel label(String id) {
        return repository.label(id);
    }

    @Override
    public SpecimenLabel reprintLabel(String id, int version, String reason, String key) {
        return repository.reprintLabel(id, version, reason, key);
    }
}
