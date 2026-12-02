package com.medpath.lis.billing.controller;

import com.medpath.lis.billing.model.CreatePaymentRequest;
import com.medpath.lis.billing.model.InvoiceDto;
import com.medpath.lis.billing.model.PaymentDto;
import com.medpath.lis.billing.repository.ExcelBillingRepository;
import com.medpath.lis.patient.model.ApiEnvelope;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/billing")
public class BillingController {
    private final ExcelBillingRepository billing;
    public BillingController(ExcelBillingRepository billing){this.billing=billing;}

    @PostMapping("/invoices")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAuthority('BILLING_CREATE')")
    public ApiEnvelope<InvoiceDto> issueInvoice(@RequestBody Map<String,String> request){
        String orderId=request.get("orderId");
        if(orderId==null||orderId.isBlank())throw new IllegalArgumentException("orderId is required.");
        return ApiEnvelope.of(billing.issueInvoice(orderId));
    }

    @GetMapping("/invoices/{invoiceId}")
    @PreAuthorize("hasAuthority('BILLING_READ')")
    public ApiEnvelope<InvoiceDto> getInvoice(@PathVariable String invoiceId){
        return ApiEnvelope.of(billing.findInvoice(invoiceId).orElseThrow(ExcelBillingRepository.UnknownInvoiceException::new));
    }

    @PostMapping("/invoices/{invoiceId}/payments")
    @PreAuthorize("hasAuthority('BILLING_CREATE')")
    public ApiEnvelope<InvoiceDto> recordPayment(@PathVariable String invoiceId,
            @Valid @RequestBody CreatePaymentRequest request,
            @RequestHeader("Idempotency-Key") String idempotencyKey){
        return ApiEnvelope.of(billing.recordPayment(invoiceId,request,idempotencyKey));
    }

    @GetMapping("/invoices/{invoiceId}/payments")
    @PreAuthorize("hasAuthority('BILLING_READ')")
    public ApiEnvelope<Map<String,Object>> paymentHistory(@PathVariable String invoiceId){
        List<PaymentDto> items=billing.paymentHistory(invoiceId);
        return ApiEnvelope.of(Map.of("items",items,"nextCursor",""));
    }
}
