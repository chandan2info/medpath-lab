package com.medpath.lis.order.service;
import com.medpath.lis.order.model.CreateOrderRequest;
import com.medpath.lis.order.model.OrderDto;
import java.util.List;
public interface OrderService {
 OrderDto create(CreateOrderRequest request,String idempotencyKey);
 List<OrderDto> findByVisitId(String visitId);
}
