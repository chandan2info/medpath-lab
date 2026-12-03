package com.medpath.lis.order.service.impl;

import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.domain.model.OrderPlacement;
import com.medpath.lis.order.repository.OrderRepository;
import com.medpath.lis.order.service.OrderService;
import org.springframework.stereotype.Service;
import java.util.List;
import java.util.Optional;

@Service
public class OrderServiceImpl implements OrderService {
    private final OrderRepository repository;
    public OrderServiceImpl(OrderRepository repository) { this.repository = repository; }
    @Override public LabOrder create(OrderPlacement request, String key) { return repository.create(request, key); }
    @Override public LabOrder createDraft(OrderPlacement request, String key) { return repository.createDraft(request, key); }
    @Override public LabOrder updateDraft(String id, OrderPlacement request, long version, String key) {
        return repository.updateDraft(id, request, version, key);
    }
    @Override public LabOrder changeStatus(String id, String status, long version, String key, String reason) {
        return repository.changeStatus(id, status, version, key, reason);
    }
    @Override public boolean deleteDraft(String id, long version) { return repository.deleteDraft(id, version); }
    @Override public Optional<LabOrder> findById(String id) { return repository.findById(id); }
    @Override public List<LabOrder> findByVisitId(String visitId) { return repository.findByVisitId(visitId); }
    @Override public List<LabOrder> findAllPlaced() { return repository.findAllPlaced(); }
}
