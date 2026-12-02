package com.medpath.lis.billing.repository;
import com.medpath.lis.billing.model.dto.CreatePaymentRequest;
import com.medpath.lis.billing.model.dto.InvoiceDto;
import com.medpath.lis.billing.model.dto.PaymentDto;
import java.util.List;
import java.util.Optional;
/** Persistence port for invoices and payments. */
public interface BillingRepository {
 InvoiceDto issueInvoice(String orderId);
 Optional<InvoiceDto> findInvoice(String id);
 Optional<InvoiceDto> findByOrderId(String orderId);
 InvoiceDto recordPayment(String invoiceId, CreatePaymentRequest request, String idempotencyKey);
 List<PaymentDto> paymentHistory(String invoiceId);
}
