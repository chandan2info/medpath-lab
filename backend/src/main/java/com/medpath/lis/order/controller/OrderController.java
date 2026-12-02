package com.medpath.lis.order.controller;

import com.medpath.lis.common.api.ApiEnvelope;
import com.medpath.lis.common.api.PageResponse;
import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.domain.model.OrderPlacement;
import com.medpath.lis.order.model.dto.CancelOrderRequest;
import com.medpath.lis.order.model.dto.CreateOrderRequest;
import com.medpath.lis.order.model.dto.OrderDto;
import com.medpath.lis.order.model.dto.OrderReviewDto;
import com.medpath.lis.order.service.OrderService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/orders")
public class OrderController {
    private final OrderService orders;
    public OrderController(OrderService orders) { this.orders = orders; }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('ORDER_CREATE')")
    public ApiEnvelope<OrderDto> create(@Valid @RequestBody CreateOrderRequest request,
            @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(toDto(orders.create(toPlacement(request), key)));
    }

    @PostMapping("/drafts")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('ORDER_CREATE')")
    public ApiEnvelope<OrderDto> createDraft(@Valid @RequestBody CreateOrderRequest request,
            @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(toDto(orders.createDraft(toPlacement(request), key)));
    }

    @GetMapping
    @PreAuthorize("hasAuthority('ORDER_READ')")
    public ApiEnvelope<PageResponse<OrderDto>> byVisit(@RequestParam String visitId) {
        return ApiEnvelope.of(new PageResponse<>(orders.findByVisitId(visitId).stream().map(this::toDto).toList(), ""));
    }

    @GetMapping("/{orderId}")
    @PreAuthorize("hasAuthority('ORDER_READ')")
    public ApiEnvelope<OrderDto> get(@PathVariable String orderId) {
        return ApiEnvelope.of(toDto(orders.findById(orderId).orElseThrow(
                () -> new com.medpath.lis.order.repository.infrastructure.excel.ExcelOrderRepository.UnknownOrderException(orderId))));
    }

    @PatchMapping("/{orderId}")
    @PreAuthorize("hasAuthority('ORDER_CREATE')")
    public ApiEnvelope<OrderDto> updateDraft(@PathVariable String orderId,
            @Valid @RequestBody CreateOrderRequest request,
            @RequestHeader("If-Match") String ifMatch,
            @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(toDto(orders.updateDraft(orderId, toPlacement(request), parseVersion(ifMatch), key)));
    }

    @GetMapping("/{orderId}/review")
    @PreAuthorize("hasAuthority('ORDER_READ')")
    public ApiEnvelope<OrderReviewDto> review(@PathVariable String orderId) {
        OrderDto order = toDto(orders.findById(orderId).orElseThrow(
                () -> new com.medpath.lis.order.repository.infrastructure.excel.ExcelOrderRepository.UnknownOrderException(orderId)));
        return ApiEnvelope.of(new OrderReviewDto(order, java.util.List.of()));
    }

    @DeleteMapping("/{orderId}")
    @ResponseStatus(HttpStatus.OK)
    @PreAuthorize("hasAuthority('ORDER_CREATE')")
    public ApiEnvelope<DeletedOrderDto> deleteDraft(@PathVariable String orderId,
            @RequestHeader("If-Match") String ifMatch) {
        orders.deleteDraft(orderId, parseVersion(ifMatch));
        return ApiEnvelope.of(new DeletedOrderDto(orderId, true));
    }

    @PostMapping("/{orderId}/confirm")
    @PreAuthorize("hasAuthority('ORDER_CREATE')")
    public ApiEnvelope<OrderDto> confirm(@PathVariable String orderId,
            @RequestHeader("If-Match") String ifMatch,
            @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(toDto(orders.changeStatus(orderId, "placed", parseVersion(ifMatch), key)));
    }

    @PostMapping("/{orderId}/cancel")
    @PreAuthorize("hasAuthority('ORDER_CREATE')")
    public ApiEnvelope<OrderDto> cancel(@PathVariable String orderId,
            @Valid @RequestBody CancelOrderRequest request,
            @RequestHeader("If-Match") String ifMatch,
            @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(toDto(orders.changeStatus(orderId, "cancelled", parseVersion(ifMatch), key)));
    }

    private OrderPlacement toPlacement(CreateOrderRequest request) {
        return new OrderPlacement(request.visitId(), request.testIds(), request.priority(), request.discountPaise());
    }
    private long parseVersion(String value) {
        try { return Long.parseLong(value.replace("\"", "").trim()); }
        catch (NumberFormatException ex) { throw new IllegalArgumentException("If-Match must contain the current order version."); }
    }
    private OrderDto toDto(LabOrder order) {
        return new OrderDto(order.id(), order.orderCode(), order.visitId(), order.patientId(), order.testIds(),
                order.priority(), order.subtotalPaise(), order.discountPaise(), order.totalPaise(),
                order.status(), order.createdAt(), order.version());
    }
    public record DeletedOrderDto(String id, boolean deleted) {}
}
