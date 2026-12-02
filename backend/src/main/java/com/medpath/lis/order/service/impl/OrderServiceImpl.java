package com.medpath.lis.order.service.impl;

import com.medpath.lis.order.model.dto.CreateOrderRequest;
import com.medpath.lis.order.model.dto.OrderDto;
import com.medpath.lis.order.repository.OrderRepository;
import com.medpath.lis.order.service.OrderService;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class OrderServiceImpl implements OrderService {
    private final OrderRepository repository;

    public OrderServiceImpl(OrderRepository repository) { this.repository = repository; }

    @Override public OrderDto create(CreateOrderRequest request, String key) { return repository.create(request, key); }
    @Override public List<OrderDto> findByVisitId(String visitId) { return repository.findByVisitId(visitId); }
}
