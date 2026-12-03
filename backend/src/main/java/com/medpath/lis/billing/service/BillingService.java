package com.medpath.lis.billing.service;

import com.medpath.lis.billing.domain.model.Invoice;
import com.medpath.lis.billing.domain.model.Payment;
import com.medpath.lis.billing.domain.model.PaymentRecording;
import java.util.List;
import java.util.Optional;

public interface BillingService {
    Invoice issueInvoice(String orderId);
    Invoice findInvoice(String id);
    List<Invoice> findAllInvoices();
    Optional<Invoice> findByOrderId(String orderId);
    Invoice recordPayment(String invoiceId, PaymentRecording request, String key);
    List<Payment> paymentHistory(String invoiceId);

    class InvoiceNotFoundException extends com.medpath.lis.common.exception.ResourceNotFoundException {
        public InvoiceNotFoundException() { super("The invoice does not exist."); }
    }
}
