package com.medpath.lis.billing.repository;

import com.medpath.lis.billing.domain.model.Invoice;
import com.medpath.lis.billing.domain.model.Payment;
import com.medpath.lis.billing.domain.model.PaymentRecording;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/** Persistence port for invoice and payment entities. */
public interface BillingRepository {
    Invoice issueInvoice(String orderId);
    Optional<Invoice> findInvoice(String id);
    List<Invoice> findAllInvoices();
    Optional<Invoice> findByOrderId(String orderId);
    Invoice recordPayment(String invoiceId, PaymentRecording request, String idempotencyKey);
    List<Payment> paymentHistory(String invoiceId);
    List<Payment> paymentHistoryForInvoices(Set<String> invoiceIds);
}
