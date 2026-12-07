package com.medpath.lis.order.controller;

import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.domain.model.OrderPlacement;
import com.medpath.lis.order.model.dto.CancelOrderRequest;
import com.medpath.lis.order.model.dto.CreateOrderRequest;
import com.medpath.lis.order.model.dto.OrderDto;
import com.medpath.lis.order.model.dto.OrderReviewDto;
import com.medpath.lis.order.model.dto.OrderUsageDto;
import com.medpath.lis.order.service.OrderService;
import com.medpath.lis.catalog.service.TestCatalogService;
import com.medpath.lis.visit.repository.VisitRepository;
import com.medpath.lis.patient.repository.PatientRepository;
import com.medpath.lis.catalog.domain.model.TestDefinition;
import java.util.ArrayList;
import java.util.List;
import com.medpath.lis.common.exception.ResourceNotFoundException;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/orders")
public class OrderController {
    private final OrderService orders;
    private final TestCatalogService catalog;
    private final VisitRepository visits;
    private final PatientRepository patients;
    public OrderController(OrderService orders, TestCatalogService catalog, VisitRepository visits, PatientRepository patients) {
        this.orders = orders; this.catalog = catalog; this.visits = visits; this.patients = patients;
    }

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

    @GetMapping("/placed")
    @PreAuthorize("hasAuthority('ORDER_READ')")
    public ApiEnvelope<PageResponse<OrderDto>> placedOrders() {
        return ApiEnvelope.of(new PageResponse<>(orders.findAllPlaced().stream().map(this::toDto).toList(), ""));
    }

    @GetMapping("/usage")
    @PreAuthorize("hasAuthority('ORDER_READ')")
    public ApiEnvelope<PageResponse<OrderUsageDto>> usage() {
        List<LabOrder> placedOrders = orders.findAllPlaced();
        java.util.Map<String, Long> counts = new java.util.HashMap<>();
        java.util.Map<String, java.util.Map<String, Long>> coOccurrences = new java.util.HashMap<>();
        for (LabOrder order : placedOrders) {
            List<String> ids = order.testIds().stream().distinct().toList();
            for (String id : ids) {
                counts.merge(id, 1L, Long::sum);
                java.util.Map<String, Long> related = coOccurrences.computeIfAbsent(id, ignored -> new java.util.HashMap<>());
                for (String other : ids) if (!id.equals(other)) related.merge(other, 1L, Long::sum);
            }
        }
        List<OrderUsageDto> usage = counts.entrySet().stream()
                .sorted(java.util.Map.Entry.<String, Long>comparingByValue().reversed().thenComparing(java.util.Map.Entry.comparingByKey()))
                .map(entry -> new OrderUsageDto(entry.getKey(), entry.getValue(),
                        coOccurrences.getOrDefault(entry.getKey(), java.util.Map.of()).entrySet().stream()
                                .sorted(java.util.Map.Entry.<String, Long>comparingByValue().reversed().thenComparing(java.util.Map.Entry.comparingByKey()))
                                .limit(5).map(java.util.Map.Entry::getKey).toList()))
                .toList();
        return ApiEnvelope.of(new PageResponse<>(usage, ""));
    }

    @GetMapping("/{orderId}")
    @PreAuthorize("hasAuthority('ORDER_READ')")
    public ApiEnvelope<OrderDto> get(@PathVariable String orderId) {
        return ApiEnvelope.of(toDto(orders.findById(orderId).orElseThrow(
                () -> new ResourceNotFoundException("Order not found: " + orderId))));
    }

    @PatchMapping("/{orderId}")
    @PreAuthorize("hasAuthority('ORDER_CREATE')")
    public ApiEnvelope<OrderDto> updateDraft(@PathVariable String orderId,
            @Valid @RequestBody CreateOrderRequest request,
            @RequestHeader("If-Match") String ifMatch,
            @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(toDto(orders.updateDraft(orderId, toPlacement(request), parseVersion(ifMatch), key)));
    }

    /** Returns the persisted order snapshot with preparation alerts derived from the active test catalogue for the local Excel workflow. */
    @GetMapping("/{orderId}/review")
    @PreAuthorize("hasAuthority('ORDER_READ')")
    public ApiEnvelope<OrderReviewDto> review(@PathVariable String orderId) {
        OrderDto order = toDto(orders.findById(orderId).orElseThrow(
                () -> new ResourceNotFoundException("Order not found: " + orderId)));
        List<OrderReviewDto.ReviewAlertDto> alerts = new ArrayList<>();
        for (TestDefinition test : catalog.findActive()) {
            if (!order.testIds().contains(test.id())) continue;
            String preparation = test.preparation();
            if (preparation != null && !preparation.isBlank() && !"None".equalsIgnoreCase(preparation.trim())) {
                boolean fasting = preparation.toLowerCase(java.util.Locale.ROOT).contains("fasting");
                alerts.add(new OrderReviewDto.ReviewAlertDto(
                        "preparation-" + test.id(), fasting ? "action" : "warning",
                        test.name() + ": " + preparation, false));
            }
        }
        if ("stat".equals(order.priority())) {
            alerts.add(new OrderReviewDto.ReviewAlertDto("stat-processing", "action",
                    "STAT processing selected. Prioritize this order for immediate processing.", false));
        }
        return ApiEnvelope.of(new OrderReviewDto(order, alerts));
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
        return ApiEnvelope.of(toDto(orders.changeStatus(orderId, "placed", parseVersion(ifMatch), key, "")));
    }

    @PostMapping("/{orderId}/cancel")
    @PreAuthorize("hasAuthority('ORDER_CREATE')")
    public ApiEnvelope<OrderDto> cancel(@PathVariable String orderId,
            @Valid @RequestBody CancelOrderRequest request,
            @RequestHeader("If-Match") String ifMatch,
            @RequestHeader("Idempotency-Key") String key) {
        return ApiEnvelope.of(toDto(orders.changeStatus(orderId, "cancelled", parseVersion(ifMatch), key, request.reason())));
    }

    private OrderPlacement toPlacement(CreateOrderRequest request) {
        return new OrderPlacement(request.visitId(), request.testIds(), request.priority(), request.discountPaise());
    }
    private long parseVersion(String value) {
        try { return Long.parseLong(value.replace("\"", "").trim()); }
        catch (NumberFormatException ex) { throw new IllegalArgumentException("If-Match must contain the current order version."); }
    }
    private OrderDto toDto(LabOrder order) {
        String visitCode = visits.findById(order.visitId()).map(com.medpath.lis.visit.domain.model.Visit::visitCode).orElse("");
        var patient = patients.findById(order.patientId()).orElse(null);
        String patientCode = patient == null ? "" : patient.patientCode();
        String patientName = patient == null ? "" : (patient.givenName() + " " + patient.familyName()).trim();
        return new OrderDto(order.id(), order.orderCode(), order.visitId(), order.patientId(), order.testIds(),
                order.priority(), order.subtotalPaise(), order.discountPaise(), order.totalPaise(),
                order.status(), order.createdAt(), order.version(), visitCode, patientCode, patientName);
    }
    public record DeletedOrderDto(String id, boolean deleted) {}
}
