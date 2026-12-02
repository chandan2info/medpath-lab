package com.medpath.lis.billing.repository;

import com.medpath.lis.billing.domain.model.Invoice;
import com.medpath.lis.billing.domain.model.Payment;
import com.medpath.lis.billing.model.dto.CreatePaymentRequest;
import java.util.List;
import java.util.Optional;

/** Persistence port for invoice and payment entities. */
public interface BillingRepository {
    Invoice issueInvoice(String orderId);
    Optional<Invoice> findInvoice(String id);
    Optional<Invoice> findByOrderId(String orderId);
    Invoice recordPayment(String invoiceId, CreatePaymentRequest request, String idempotencyKey);
    List<Payment> paymentHistory(String invoiceId);
}
