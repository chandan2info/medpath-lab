package com.medpath.lis.billing.controller;

import com.medpath.lis.billing.domain.model.Invoice;
import com.medpath.lis.billing.domain.model.Payment;
import com.medpath.lis.billing.domain.model.PaymentRecording;
import com.medpath.lis.billing.model.dto.CreateInvoiceRequest;
import com.medpath.lis.billing.model.dto.CreatePaymentRequest;
import com.medpath.lis.billing.model.dto.InvoiceDto;
import com.medpath.lis.billing.model.dto.PaymentDto;
import com.medpath.lis.billing.service.BillingService;
import com.medpath.lis.common.response.ApiEnvelope;
import com.medpath.lis.common.response.PageResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/billing")
public class BillingController {
    private final BillingService billing;

    public BillingController(BillingService billing) {
        this.billing = billing;
    }

    @PostMapping("/invoices")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('BILLING_CREATE')")
    public ApiEnvelope<InvoiceDto> issueInvoice(@Valid @RequestBody CreateInvoiceRequest request) {
        return ApiEnvelope.of(toDto(billing.issueInvoice(request.orderId())));
    }

    @GetMapping("/invoices")
    @PreAuthorize("hasAuthority('BILLING_READ')")
    public ApiEnvelope<PageResponse<InvoiceDto>> listInvoices() {
        return ApiEnvelope.of(new PageResponse<>(
                billing.findAllInvoices().stream().map(this::toDto).toList(), ""));
    }

    @GetMapping("/invoices/{invoiceId}")
    @PreAuthorize("hasAuthority('BILLING_READ')")
    public ApiEnvelope<InvoiceDto> getInvoice(@PathVariable String invoiceId) {
        return ApiEnvelope.of(toDto(billing.findInvoice(invoiceId)));
    }

    @PostMapping("/invoices/{invoiceId}/payments")
    @PreAuthorize("hasAuthority('BILLING_CREATE')")
    public ApiEnvelope<InvoiceDto> recordPayment(@PathVariable String invoiceId,
            @Valid @RequestBody CreatePaymentRequest request,
            @RequestHeader("Idempotency-Key") String idempotencyKey) {
        PaymentRecording recording = new PaymentRecording(
                request.amountPaise(), request.method(), request.providerReference());
        return ApiEnvelope.of(toDto(billing.recordPayment(invoiceId, recording, idempotencyKey)));
    }

    @GetMapping("/invoices/{invoiceId}/payments")
    @PreAuthorize("hasAuthority('BILLING_READ')")
    public ApiEnvelope<PageResponse<PaymentDto>> paymentHistory(@PathVariable String invoiceId) {
        return ApiEnvelope.of(new PageResponse<>(
                billing.paymentHistory(invoiceId).stream().map(this::toDto).toList(), ""));
    }

    private InvoiceDto toDto(Invoice invoice) {
        return new InvoiceDto(invoice.id(), invoice.invoiceNumber(), invoice.orderId(), invoice.currency(),
                invoice.totalPaise(), invoice.paidPaise(), invoice.balancePaise(), invoice.status(), invoice.version());
    }

    private PaymentDto toDto(Payment payment) {
        return new PaymentDto(payment.id(), payment.amountPaise(), payment.currency(), payment.method(),
                payment.status(), payment.providerReference(), payment.recordedAt());
    }
}
