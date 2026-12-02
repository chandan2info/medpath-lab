package com.medpath.lis.order.service;
import com.medpath.lis.order.model.dto.CreateOrderRequest;
import com.medpath.lis.order.model.dto.OrderDto;
import java.util.List;
public interface OrderService { OrderDto create(CreateOrderRequest request,String key); List<OrderDto> findByVisitId(String visitId); }
