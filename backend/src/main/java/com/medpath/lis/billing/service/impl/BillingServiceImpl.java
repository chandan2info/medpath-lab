package com.medpath.lis.billing.service.impl;

import com.medpath.lis.billing.domain.model.Invoice;
import com.medpath.lis.billing.domain.model.Payment;
import com.medpath.lis.billing.domain.model.PaymentRecording;
import com.medpath.lis.billing.repository.BillingRepository;
import com.medpath.lis.billing.service.BillingService;
import org.springframework.stereotype.Service;
import java.util.List;
import java.util.Optional;
import java.util.Set;

@Service
public class BillingServiceImpl implements BillingService {
    private final BillingRepository repository;
    public BillingServiceImpl(BillingRepository repository) { this.repository = repository; }
    @Override public Invoice issueInvoice(String orderId) { return repository.issueInvoice(orderId); }
    @Override public Invoice findInvoice(String id) { return repository.findInvoice(id).orElseThrow(BillingService.InvoiceNotFoundException::new); }
    @Override public List<Invoice> findAllInvoices() { return repository.findAllInvoices(); }
    @Override public Optional<Invoice> findByOrderId(String orderId) { return repository.findByOrderId(orderId); }
    @Override public Invoice recordPayment(String invoiceId, PaymentRecording request, String key) { return repository.recordPayment(invoiceId, request, key); }
    @Override public List<Payment> paymentHistory(String invoiceId) { return repository.paymentHistory(invoiceId); }
    @Override public List<Payment> paymentHistoryForInvoices(Set<String> invoiceIds) { return repository.paymentHistoryForInvoices(invoiceIds); }
}
