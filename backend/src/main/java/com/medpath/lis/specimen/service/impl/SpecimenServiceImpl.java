package com.medpath.lis.specimen.service.impl;

import com.medpath.lis.specimen.model.dto.*;
import com.medpath.lis.specimen.repository.SpecimenRepository;
import com.medpath.lis.specimen.service.SpecimenService;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Optional;

@Service
public class SpecimenServiceImpl implements SpecimenService {
    private final SpecimenRepository repository;

    public SpecimenServiceImpl(SpecimenRepository repository) {
        this.repository = repository;
    }

    @Override public CollectionPlanDto collectionPlan(String orderId) { return repository.collectionPlan(orderId); }
    @Override public List<SpecimenDto> collect(CreateCollectionRequest request, String key) { return repository.collect(request, key); }
    @Override public List<SpecimenDto> queue(String status, String priority, String query) { return repository.queue(status, priority, query); }
    @Override public Optional<SpecimenDto> findById(String id) { return repository.findById(id); }
    @Override public SpecimenDto transition(String id, String action, long version, String key, String reason) { return repository.transition(id, action, version, key, reason); }
    @Override public List<SpecimenEventDto> events(String id) { return repository.events(id); }
    @Override public SpecimenLabelDto label(String id) { return repository.label(id); }
    @Override public Map<String, Object> reprintLabel(String id, int version, String reason, String key) { return repository.reprintLabel(id, version, reason, key); }
}
