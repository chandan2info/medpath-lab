package com.medpath.lis.order.repository;
import com.medpath.lis.order.model.dto.CreateOrderRequest;
import com.medpath.lis.order.model.dto.OrderDto;
import java.util.List;
import java.util.Optional;
/** Persistence port for test orders. */
public interface OrderRepository {
 OrderDto create(CreateOrderRequest request);
 OrderDto create(CreateOrderRequest request, String idempotencyKey);
 List<OrderDto> findByVisitId(String visitId);
 Optional<OrderDto> findById(String id);
}
