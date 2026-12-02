package com.medpath.lis.specimen;

import com.medpath.lis.billing.domain.model.PaymentRecording;
import com.medpath.lis.billing.repository.infrastructure.excel.ExcelBillingRepository;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestCatalogRepository;
import com.medpath.lis.order.domain.model.OrderPlacement;
import com.medpath.lis.order.repository.infrastructure.excel.ExcelOrderRepository;
import com.medpath.lis.patient.domain.model.PatientRegistration;
import com.medpath.lis.patient.repository.infrastructure.excel.ExcelPatientRepository;
import com.medpath.lis.specimen.domain.model.ChecklistCompletion;
import com.medpath.lis.specimen.domain.model.SpecimenCollection;

import com.medpath.lis.specimen.repository.infrastructure.excel.ExcelSpecimenRepository;
import com.medpath.lis.visit.domain.model.VisitRegistration;
import com.medpath.lis.visit.repository.infrastructure.excel.ExcelVisitRepository;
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
        var patient = patients.create(new PatientRegistration("A", "B", "1990-01-01", "female",
                "9876543210", "", "", ""));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new VisitRegistration(patient.id(), "Walk-in", "", "", "At lab counter",
                "", "", "", "", "", ""));
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits, catalog);
        var order = orders.create(new OrderPlacement(visit.id(), List.of("CBC", "ESR"), "routine", 0));
        ExcelBillingRepository billing = new ExcelBillingRepository(tempDirectory.toString(), orders);
        var invoice = billing.issueInvoice(order.id());
        billing.recordPayment(invoice.id(), new PaymentRecording(10000, "cash", ""), "pay-1");
        ExcelSpecimenRepository specimens = new ExcelSpecimenRepository(tempDirectory.toString(), orders, catalog, patients, billing);
        var request = new SpecimenCollection(order.id(), Instant.now().toString(), List.of(
                new ChecklistCompletion("identity", true), new ChecklistCompletion("barcode", true),
                new ChecklistCompletion("mixed", true), new ChecklistCompletion("sealed", true),
                new ChecklistCompletion("consent", true)), "", "Operator", "fasting", "Lab");
        var sample = specimens.collect(request, "collect-1").getFirst();
        var retry = specimens.collect(request, "collect-1").getFirst();
        assertEquals(sample.id(), retry.id());
        assertEquals("collected", sample.status());
        assertEquals(1, sample.specimenGroups().size());

        var initialLabel = specimens.label(sample.id());
        assertEquals(1, initialLabel.labelVersion());
        var reprintedLabel = specimens.reprintLabel(sample.id(), 1, "Damaged label", "label-reprint-1");
        assertEquals(2, reprintedLabel.labelVersion());
        var reprintRetry = specimens.reprintLabel(sample.id(), 1, "Damaged label", "label-reprint-1");
        assertEquals(2, reprintRetry.labelVersion());
        assertEquals(reprintedLabel.barcode(), reprintRetry.barcode());
        var secondReprint = specimens.reprintLabel(sample.id(), 2, "Second damaged label", "label-reprint-2");
        assertEquals(3, secondReprint.labelVersion());
        var originalRetryAfterLaterReprint = specimens.reprintLabel(sample.id(), 1, "Damaged label", "label-reprint-1");
        assertEquals(2, originalRetryAfterLaterReprint.labelVersion());
        assertThrows(ExcelSpecimenRepository.InvalidSpecimenTransitionException.class,
                () -> specimens.reprintLabel(sample.id(), 1, "Different reason", "label-reprint-1"));
        assertThrows(ExcelSpecimenRepository.StaleSpecimenVersionException.class,
                () -> specimens.reprintLabel(sample.id(), 1, "Stale request", "label-reprint-3"));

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
