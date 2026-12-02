package com.medpath.lis.order.service.impl;

import com.medpath.lis.order.model.dto.CreateOrderRequest;
import com.medpath.lis.order.model.dto.OrderDto;
import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.domain.model.OrderPlacement;
import com.medpath.lis.order.repository.OrderRepository;
import com.medpath.lis.order.service.OrderService;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class OrderServiceImpl implements OrderService {
    private final OrderRepository repository;

    public OrderServiceImpl(OrderRepository repository) { this.repository = repository; }

    @Override public OrderDto create(CreateOrderRequest request, String key) { return toDto(repository.create(new OrderPlacement(request.visitId(), request.testIds(), request.priority(), request.discountPaise()), key)); }
    @Override public List<OrderDto> findByVisitId(String visitId) { return repository.findByVisitId(visitId).stream().map(this::toDto).toList(); }

    private OrderDto toDto(LabOrder order) {
        return new OrderDto(order.id(), order.orderCode(), order.visitId(), order.patientId(), order.testIds(),
                order.priority(), order.subtotalPaise(), order.discountPaise(), order.totalPaise(), order.status(),
                order.createdAt(), order.version());
    }
}
