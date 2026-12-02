package com.medpath.lis.order.controller;

import com.medpath.lis.order.model.dto.CreateOrderRequest;
import com.medpath.lis.order.model.dto.OrderDto;
import com.medpath.lis.order.service.OrderService;
import com.medpath.lis.common.api.ApiEnvelope;
import com.medpath.lis.common.api.PageResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/orders")
public class OrderController {
    private final OrderService orders;
    public OrderController(OrderService orders){this.orders=orders;}

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('ORDER_CREATE')")
    public ApiEnvelope<OrderDto> create(@Valid @RequestBody CreateOrderRequest request,
            @RequestHeader("Idempotency-Key") String idempotencyKey){
        return ApiEnvelope.of(orders.create(request,idempotencyKey));
    }

    @GetMapping
    @PreAuthorize("hasAuthority('ORDER_READ')")
    public ApiEnvelope<PageResponse<OrderDto>> byVisit(@RequestParam String visitId){
        return ApiEnvelope.of(new PageResponse<>(orders.findByVisitId(visitId), ""));
    }
}
