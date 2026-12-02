package com.medpath.lis.billing.service.impl;

import com.medpath.lis.billing.model.dto.CreatePaymentRequest;
import com.medpath.lis.billing.model.dto.InvoiceDto;
import com.medpath.lis.billing.model.dto.PaymentDto;
import com.medpath.lis.billing.repository.BillingRepository;
import com.medpath.lis.billing.service.BillingService;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class BillingServiceImpl implements BillingService {
    private final BillingRepository repository;

    public BillingServiceImpl(BillingRepository repository) { this.repository = repository; }

    @Override public InvoiceDto issueInvoice(String orderId) { return repository.issueInvoice(orderId); }
    @Override public InvoiceDto findInvoice(String id) { return repository.findInvoice(id).orElseThrow(BillingRepository.InvoiceNotFoundException::new); }
    @Override public InvoiceDto recordPayment(String invoiceId, CreatePaymentRequest request, String key) { return repository.recordPayment(invoiceId, request, key); }
    @Override public List<PaymentDto> paymentHistory(String invoiceId) { return repository.paymentHistory(invoiceId); }
}
