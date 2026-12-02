package com.medpath.lis.order.controller;

import com.medpath.lis.order.model.CreateOrderRequest;
import com.medpath.lis.order.model.OrderDto;
import com.medpath.lis.order.repository.ExcelOrderRepository;
import com.medpath.lis.patient.model.ApiEnvelope;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/orders")
public class OrderController {
    private final ExcelOrderRepository orders;
    public OrderController(ExcelOrderRepository orders){this.orders=orders;}

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('ORDER_CREATE')")
    public ApiEnvelope<OrderDto> create(@Valid @RequestBody CreateOrderRequest request,
            @RequestHeader("Idempotency-Key") String idempotencyKey){
        return ApiEnvelope.of(orders.create(request,idempotencyKey));
    }

    @GetMapping
    @PreAuthorize("hasAuthority('ORDER_READ')")
    public ApiEnvelope<Map<String,Object>> byVisit(@RequestParam String visitId){
        List<OrderDto> items=orders.findByVisitId(visitId);
        return ApiEnvelope.of(Map.of("items",items,"nextCursor",""));
    }
}
