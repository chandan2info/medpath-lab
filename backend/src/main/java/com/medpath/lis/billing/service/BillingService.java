package com.medpath.lis.billing.service;
import com.medpath.lis.billing.model.dto.CreatePaymentRequest;
import com.medpath.lis.billing.model.dto.InvoiceDto;
import com.medpath.lis.billing.model.dto.PaymentDto;
import java.util.List;
public interface BillingService {
    InvoiceDto issueInvoice(String orderId);
    InvoiceDto findInvoice(String id);
    InvoiceDto recordPayment(String invoiceId, CreatePaymentRequest request, String key);
    List<PaymentDto> paymentHistory(String invoiceId);

    class InvoiceNotFoundException extends RuntimeException {
        public InvoiceNotFoundException() { super("The invoice does not exist."); }
    }
}
