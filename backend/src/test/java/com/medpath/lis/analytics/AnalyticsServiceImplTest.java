package com.medpath.lis.analytics;

import com.medpath.lis.analytics.service.impl.AnalyticsServiceImpl;
import com.medpath.lis.billing.domain.model.Invoice;
import com.medpath.lis.billing.domain.model.Payment;
import com.medpath.lis.billing.service.BillingService;
import com.medpath.lis.catalog.service.TestCatalogService;
import com.medpath.lis.order.service.OrderService;
import com.medpath.lis.report.service.ReportService;
import com.medpath.lis.result.service.ResultService;
import com.medpath.lis.specimen.service.SpecimenService;
import com.medpath.lis.visit.service.VisitService;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

class AnalyticsServiceImplTest {
    private final BillingService billing = mock(BillingService.class);
    private final OrderService orders = mock(OrderService.class);
    private final VisitService visits = mock(VisitService.class);
    private final SpecimenService specimens = mock(SpecimenService.class);
    private final ResultService results = mock(ResultService.class);
    private final ReportService reports = mock(ReportService.class);
    private final TestCatalogService catalogue = mock(TestCatalogService.class);
    private final AnalyticsServiceImpl service = new AnalyticsServiceImpl(
            billing, orders, visits, specimens, results, reports, catalogue);

    @Test
    void summaryScopesSettledPaymentsToSelectedDatesAndKeepsOutstandingAsCurrentBalance() {
        Invoice invoice = new Invoice("invoice-id", "INV-2026-00001", "order-id", "INR",
                10_000, 3_000, 7_000, "partial", 1);
        when(orders.findAllPlaced()).thenReturn(List.of());
        when(specimens.queue(null, null, null)).thenReturn(List.of());
        when(results.list()).thenReturn(List.of());
        when(reports.list(null, null)).thenReturn(List.of());
        when(billing.findAllInvoices()).thenReturn(List.of(invoice));
        when(billing.paymentHistory("invoice-id")).thenReturn(List.of(
                new Payment("payment-id", "PAY-2026-00001", 1_000, "INR", "cash",
                        "settled", "", "2026-12-05T12:30:00Z"),
                new Payment("payment-id-2", "PAY-2026-00002", 2_000, "INR", "cash",
                        "settled", "", "2026-11-30T12:30:00Z")));
        when(visits.findAll()).thenReturn(List.of());
        when(catalogue.findActive()).thenReturn(List.of());

        var summary = service.summarize(LocalDate.parse("2026-12-01"),
                LocalDate.parse("2026-12-07"), "all");

        assertThat(summary.totalOrders()).isZero();
        assertThat(summary.paymentsReceivedPaise()).isEqualTo(1_000);
        assertThat(summary.outstandingDuesPaise()).isEqualTo(7_000);
        assertThat(summary.collectionRatePct()).isZero();
        assertThat(summary.trend()).hasSize(7);
        verify(billing).paymentHistory("invoice-id");
    }

    @Test
    void rejectsReversedOrExcessivelyLongDateRanges() {
        assertThatThrownBy(() -> service.summarize(LocalDate.parse("2026-12-07"),
                LocalDate.parse("2026-12-01"), "all")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> service.summarize(LocalDate.parse("2024-01-01"),
                LocalDate.parse("2026-12-31"), "all")).isInstanceOf(IllegalArgumentException.class);
        verifyNoInteractions(billing, orders, visits, specimens, results, reports, catalogue);
    }
}
