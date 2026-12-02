package com.medpath.lis.billing;

import com.medpath.lis.billing.model.dto.CreatePaymentRequest;
import com.medpath.lis.billing.repository.ExcelBillingRepository;
import com.medpath.lis.catalog.repository.ExcelTestCatalogRepository;
import com.medpath.lis.order.model.dto.CreateOrderRequest;
import com.medpath.lis.order.repository.ExcelOrderRepository;
import com.medpath.lis.patient.model.dto.CreatePatientRequest;
import com.medpath.lis.patient.repository.ExcelPatientRepository;
import com.medpath.lis.visit.model.dto.CreateVisitRequest;
import com.medpath.lis.visit.repository.ExcelVisitRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class ExcelBillingRepositoryTest {
    @TempDir Path tempDirectory;

    private ExcelBillingRepository repository() {
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new CreatePatientRequest("Asha","Sharma","1990-04-12","female",
                "9876543210","asha@example.com","O+","Bengaluru"));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new CreateVisitRequest(patient.id(),"Walk-in","Self / Walk-in","Unknown",
                "At lab counter","","","","","",""));
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));
        orders.create(new CreateOrderRequest(visit.id(), List.of("CBC","ESR"), "routine", 0));
        return new ExcelBillingRepository(tempDirectory.toString(), orders);
    }

    @Test
    void issuesOneInvoicePerOrderAndRecordsPartialThenFinalPayment() {
        ExcelBillingRepository billing = repository();
        // The order is deterministic from the only row in the test order workbook.
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.findAll().getFirst();
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.findByPatientId(patient.id()).getFirst();
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));
        var order = orders.findByVisitId(visit.id()).getFirst();

        var invoice = billing.issueInvoice(order.id());
        assertEquals(28000, invoice.totalPaise());
        assertEquals(invoice.id(), billing.issueInvoice(order.id()).id());

        var partial = billing.recordPayment(invoice.id(), new CreatePaymentRequest(10000,"cash","cash-001"),"pay-key-1");
        assertEquals(10000, partial.paidPaise());
        assertEquals(18000, partial.balancePaise());
        assertEquals("partial", partial.status());

        var retry = billing.recordPayment(invoice.id(), new CreatePaymentRequest(10000,"cash","cash-001"),"pay-key-1");
        assertEquals(partial.version(), retry.version());
        assertEquals(1, billing.paymentHistory(invoice.id()).size());

        var paid = billing.recordPayment(invoice.id(), new CreatePaymentRequest(18000,"upi","upi-002"),"pay-key-2");
        assertEquals(0, paid.balancePaise());
        assertEquals("paid", paid.status());
        assertTrue(tempDirectory.resolve("Data/Billing.xlsx").toFile().isFile());
    }

    @Test
    void rejectsOverpaymentAndUnknownPaymentMethod() {
        ExcelBillingRepository billing = repository();
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.findAll().getFirst();
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.findByPatientId(patient.id()).getFirst();
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));
        var order = orders.findByVisitId(visit.id()).getFirst();
        var invoice = billing.issueInvoice(order.id());

        assertThrows(ExcelBillingRepository.InvalidPaymentException.class,
                () -> billing.recordPayment(invoice.id(), new CreatePaymentRequest(28001,"cash",""),"overpay"));
        assertThrows(ExcelBillingRepository.InvalidPaymentException.class,
                () -> billing.recordPayment(invoice.id(), new CreatePaymentRequest(100,"crypto",""),"bad-method"));
    }
}
