package com.medpath.lis.billing.service;
import com.medpath.lis.billing.model.CreatePaymentRequest;
import com.medpath.lis.billing.model.InvoiceDto;
import com.medpath.lis.billing.model.PaymentDto;
import java.util.List;
import java.util.Optional;
public interface BillingService {
 InvoiceDto issueInvoice(String orderId);
 Optional<InvoiceDto> findInvoice(String id);
 InvoiceDto recordPayment(String invoiceId,CreatePaymentRequest request,String idempotencyKey);
 List<PaymentDto> paymentHistory(String invoiceId);
}
