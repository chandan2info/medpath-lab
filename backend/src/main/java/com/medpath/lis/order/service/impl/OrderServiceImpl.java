package com.medpath.lis.order.service.impl;

import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.domain.model.OrderPlacement;
import com.medpath.lis.order.repository.OrderRepository;
import com.medpath.lis.order.service.OrderService;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class OrderServiceImpl implements OrderService {
    private final OrderRepository repository;

    public OrderServiceImpl(OrderRepository repository) {
        this.repository = repository;
    }

    @Override
    public LabOrder create(OrderPlacement request, String key) {
        return repository.create(request, key);
    }

    @Override
    public List<LabOrder> findByVisitId(String visitId) {
        return repository.findByVisitId(visitId);
    }
}
