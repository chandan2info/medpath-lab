package com.medpath.lis.billing.service.impl;

import com.medpath.lis.billing.model.dto.CreatePaymentRequest;
import com.medpath.lis.billing.model.dto.InvoiceDto;
import com.medpath.lis.billing.domain.model.Invoice;
import com.medpath.lis.billing.model.dto.PaymentDto;
import com.medpath.lis.billing.domain.model.Payment;
import com.medpath.lis.billing.domain.model.PaymentRecording;
import com.medpath.lis.billing.repository.BillingRepository;
import com.medpath.lis.billing.service.BillingService;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class BillingServiceImpl implements BillingService {
    private final BillingRepository repository;

    public BillingServiceImpl(BillingRepository repository) { this.repository = repository; }

    @Override public InvoiceDto issueInvoice(String orderId) { return toDto(repository.issueInvoice(orderId)); }
    @Override public InvoiceDto findInvoice(String id) { return toDto(repository.findInvoice(id).orElseThrow(BillingService.InvoiceNotFoundException::new)); }
    @Override public InvoiceDto recordPayment(String invoiceId, CreatePaymentRequest request, String key) { return toDto(repository.recordPayment(invoiceId, new PaymentRecording(request.amountPaise(), request.method(), request.providerReference()), key)); }
    @Override public List<PaymentDto> paymentHistory(String invoiceId) { return repository.paymentHistory(invoiceId).stream().map(this::toDto).toList(); }

    private InvoiceDto toDto(Invoice invoice) {
        return new InvoiceDto(invoice.id(), invoice.invoiceNumber(), invoice.orderId(), invoice.currency(),
                invoice.totalPaise(), invoice.paidPaise(), invoice.balancePaise(), invoice.status(), invoice.version());
    }

    private PaymentDto toDto(Payment payment) {
        return new PaymentDto(payment.id(), payment.amountPaise(), payment.currency(), payment.method(),
                payment.status(), payment.providerReference(), payment.recordedAt());
    }
}
