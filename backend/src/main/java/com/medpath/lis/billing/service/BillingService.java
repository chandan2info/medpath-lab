package com.medpath.lis.billing.service;
import com.medpath.lis.billing.model.CreatePaymentRequest;
import com.medpath.lis.billing.model.InvoiceDto;
import com.medpath.lis.billing.model.PaymentDto;
import java.util.List;
public interface BillingService { InvoiceDto issueInvoice(String orderId); InvoiceDto findInvoice(String id); InvoiceDto recordPayment(String invoiceId,CreatePaymentRequest request,String key); List<PaymentDto> paymentHistory(String invoiceId); }
