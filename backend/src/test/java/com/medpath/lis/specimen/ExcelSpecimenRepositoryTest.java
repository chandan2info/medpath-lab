package com.medpath.lis.specimen;

import com.medpath.lis.billing.model.dto.CreatePaymentRequest;
import com.medpath.lis.billing.repository.ExcelBillingRepository;
import com.medpath.lis.catalog.repository.ExcelTestCatalogRepository;
import com.medpath.lis.order.model.dto.CreateOrderRequest;
import com.medpath.lis.order.repository.ExcelOrderRepository;
import com.medpath.lis.patient.model.dto.CreatePatientRequest;
import com.medpath.lis.patient.repository.ExcelPatientRepository;
import com.medpath.lis.specimen.model.dto.ChecklistItemRequest;
import com.medpath.lis.specimen.model.dto.CreateCollectionRequest;
import com.medpath.lis.specimen.repository.ExcelSpecimenRepository;
import com.medpath.lis.visit.model.dto.CreateVisitRequest;
import com.medpath.lis.visit.repository.ExcelVisitRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class ExcelSpecimenRepositoryTest {
    @TempDir Path tempDirectory;

    @Test
    void createsCollectionAndEnforcesPaymentAndVersionRules() {
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new CreatePatientRequest("A", "B", "1990-01-01", "female",
                "9876543210", "", "", ""));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new CreateVisitRequest(patient.id(), "Walk-in", "", "", "At lab counter",
                "", "", "", "", "", ""));
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits, catalog);
        var order = orders.create(new CreateOrderRequest(visit.id(), List.of("CBC", "ESR"), "routine", 0));
        ExcelBillingRepository billing = new ExcelBillingRepository(tempDirectory.toString(), orders);
        var invoice = billing.issueInvoice(order.id());
        billing.recordPayment(invoice.id(), new CreatePaymentRequest(10000, "cash", ""), "pay-1");
        ExcelSpecimenRepository specimens = new ExcelSpecimenRepository(tempDirectory.toString(), orders, catalog, patients, billing);
        var request = new CreateCollectionRequest(order.id(), Instant.now().toString(), List.of(
                new ChecklistItemRequest("identity", true), new ChecklistItemRequest("barcode", true),
                new ChecklistItemRequest("mixed", true), new ChecklistItemRequest("sealed", true),
                new ChecklistItemRequest("consent", true)), "", "Operator", "fasting", "Lab");
        var sample = specimens.collect(request, "collect-1").getFirst();
        var retry = specimens.collect(request, "collect-1").getFirst();
        assertEquals(sample.id(), retry.id());
        assertEquals("collected", sample.status());
        assertEquals(1, sample.specimenGroups().size());
        var received = specimens.transition(sample.id(), "receive", 1, "receive-1", "");
        assertEquals("received", received.status());
        var processing = specimens.transition(sample.id(), "start-processing", 2, "processing-1", "");
        assertEquals("processing", processing.status());
        var ready = specimens.transition(sample.id(), "results-entered", 3, "results-1", "");
        assertEquals("results_entered", ready.status());
        assertThrows(ExcelSpecimenRepository.StaleSpecimenVersionException.class,
                () -> specimens.transition(sample.id(), "start-processing", 1, "stale-1", ""));
        assertTrue(tempDirectory.resolve("Data/Samples.xlsx").toFile().isFile());
    }
}
