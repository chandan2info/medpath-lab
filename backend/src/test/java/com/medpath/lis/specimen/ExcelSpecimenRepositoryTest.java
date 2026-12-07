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

    private void createTestMaster() throws Exception {
        Path directory = tempDirectory.resolve("Configuration");
        java.nio.file.Files.createDirectories(directory);
        Path path = directory.resolve("Test_Master.xlsx");
        if (java.nio.file.Files.exists(path)) return;
        try (org.apache.poi.xssf.usermodel.XSSFWorkbook workbook = new org.apache.poi.xssf.usermodel.XSSFWorkbook();
             java.io.OutputStream out = java.nio.file.Files.newOutputStream(path)) {
            org.apache.poi.ss.usermodel.Sheet sheet = workbook.createSheet("Tests");
            org.apache.poi.ss.usermodel.Row header = sheet.createRow(0);
            String[] headers = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
            for (int i = 0; i < headers.length; i++) header.createCell(i).setCellValue(headers[i]);
            String[][] tests = {
                {"CBC","Complete blood count","Haematology","20000","4","EDTA","Whole blood","None","true"},
                {"ESR","ESR","Haematology","8000","2","EDTA","Whole blood","None","true"},
                {"KFT","Kidney function test","Biochemistry","50000","6","SST","Serum","None","true"}
            };
            for (int r = 0; r < tests.length; r++) {
                org.apache.poi.ss.usermodel.Row row = sheet.createRow(r + 1);
                for (int c = 0; c < tests[r].length; c++) row.createCell(c).setCellValue(tests[r][c]);
            }
            workbook.write(out);
        }
    }

    private void createTestPackageMaster() throws Exception {
        Path directory = tempDirectory.resolve("Configuration");
        java.nio.file.Files.createDirectories(directory);
        Path path = directory.resolve("Test_Packages.xlsx");
        if (java.nio.file.Files.exists(path)) return;
        try (org.apache.poi.xssf.usermodel.XSSFWorkbook workbook = new org.apache.poi.xssf.usermodel.XSSFWorkbook();
             java.io.OutputStream out = java.nio.file.Files.newOutputStream(path)) {
            org.apache.poi.ss.usermodel.Sheet sheet = workbook.createSheet("Packages");
            org.apache.poi.ss.usermodel.Row header = sheet.createRow(0);
            String[] headers = {"id","name","testIds","active"};
            for (int i = 0; i < headers.length; i++) header.createCell(i).setCellValue(headers[i]);
            String[][] packages = {{"PKG-CBC","CBC Package","CBC","true"}};
            for (int r = 0; r < packages.length; r++) {
                org.apache.poi.ss.usermodel.Row row = sheet.createRow(r + 1);
                for (int c = 0; c < packages[r].length; c++) row.createCell(c).setCellValue(packages[r][c]);
            }
            workbook.write(out);
        }
    }



    @Test
    void createsCollectionAndEnforcesPaymentAndVersionRules() throws Exception {
        createTestMaster();
        createTestPackageMaster();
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
        assertTrue(sample.accessionNumber().matches("SMP-\\d{4}-\\d{5}"));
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
        var correctionRequired = specimens.transition(sample.id(), "return-for-correction", 4, "result-return-1", "Correct CBC values");
        assertEquals("correction_required", correctionRequired.status());
        var resubmitted = specimens.transition(sample.id(), "results-entered", 5, "result-resubmit-1", "");
        assertEquals("results_entered", resubmitted.status());
        var reportReady = specimens.transition(sample.id(), "report-generated", 6, "report-generated-1", "");
        assertEquals("report_generated", reportReady.status());
        var dispatched = specimens.transition(sample.id(), "dispatched", 7, "report-dispatched-1", "");
        assertEquals("dispatched", dispatched.status());
        var dispatchRetry = specimens.transition(sample.id(), "dispatched", 7, "report-dispatched-1", "");
        assertEquals("dispatched", dispatchRetry.status());
        assertThrows(ExcelSpecimenRepository.StaleSpecimenVersionException.class,
                () -> specimens.transition(sample.id(), "start-processing", 1, "stale-1", ""));
        assertTrue(tempDirectory.resolve("Data/Samples.xlsx").toFile().isFile());
    }

    @Test
    void collectionMinimumIsEvaluatedSeparatelyForEachInvoice() throws Exception {
        createTestMaster();
        createTestPackageMaster();
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new PatientRegistration("Invoice", "Eligibility", "1990-01-01", "female",
                "9876543210", "", "", ""));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new VisitRegistration(patient.id(), "Walk-in", "", "", "At lab counter",
                "", "", "", "", "", ""));
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits, catalog);
        ExcelBillingRepository billing = new ExcelBillingRepository(tempDirectory.toString(), orders);

        var firstOrder = orders.create(new OrderPlacement(visit.id(), List.of("CBC"), "routine", 0));
        var firstInvoice = billing.issueInvoice(firstOrder.id());
        billing.recordPayment(firstInvoice.id(), new PaymentRecording(10_000, "cash", ""), "invoice-one-payment");

        var secondOrder = orders.create(new OrderPlacement(visit.id(), List.of("ESR"), "routine", 0));
        var secondInvoice = billing.issueInvoice(secondOrder.id());
        billing.recordPayment(secondInvoice.id(), new PaymentRecording(6_000, "cash", ""), "invoice-two-payment-1");

        ExcelSpecimenRepository specimens = new ExcelSpecimenRepository(
                tempDirectory.toString(), orders, catalog, patients, billing);
        var request = new SpecimenCollection(secondOrder.id(), Instant.now().toString(), List.of(
                new ChecklistCompletion("identity", true), new ChecklistCompletion("barcode", true),
                new ChecklistCompletion("mixed", true), new ChecklistCompletion("sealed", true),
                new ChecklistCompletion("consent", true)), "", "Operator", "fasting", "Lab");

        // The first invoice has received ₹100, but that payment must not make
        // the separate ₹80 invoice eligible while it has only received ₹60.
        assertThrows(ExcelSpecimenRepository.PaymentRequiredException.class,
                () -> specimens.collect(request, "invoice-two-collection-before-minimum"));

        billing.recordPayment(secondInvoice.id(), new PaymentRecording(2_000, "cash", ""), "invoice-two-payment-2");
        var collected = specimens.collect(request, "invoice-two-collection-after-minimum");
        assertEquals(1, collected.size());
        assertEquals("collected", collected.getFirst().status());
    }


    @Test
    void generatesReportFromProcessingSpecimenForPreviouslyApprovedResults() throws Exception {
        createTestMaster();
        createTestPackageMaster();
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new PatientRegistration("Legacy", "Approved", "1990-01-01", "female",
                "9876543210", "", "", ""));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new VisitRegistration(patient.id(), "Walk-in", "", "", "At lab counter",
                "", "", "", "", "", ""));
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits, catalog);
        var order = orders.create(new OrderPlacement(visit.id(), List.of("CBC"), "routine", 0));
        ExcelBillingRepository billing = new ExcelBillingRepository(tempDirectory.toString(), orders);
        var invoice = billing.issueInvoice(order.id());
        billing.recordPayment(invoice.id(), new PaymentRecording(10_000, "cash", ""), "legacy-payment");
        ExcelSpecimenRepository specimens = new ExcelSpecimenRepository(
                tempDirectory.toString(), orders, catalog, patients, billing);
        var request = new SpecimenCollection(order.id(), Instant.now().toString(), List.of(
                new ChecklistCompletion("identity", true), new ChecklistCompletion("barcode", true),
                new ChecklistCompletion("mixed", true), new ChecklistCompletion("sealed", true),
                new ChecklistCompletion("consent", true)), "", "Operator", "fasting", "Lab");
        var sample = specimens.collect(request, "legacy-collection").getFirst();
        var received = specimens.transition(sample.id(), "receive", sample.version(), "legacy-receive", "");
        var processing = specimens.transition(received.id(), "start-processing", received.version(), "legacy-processing", "");

        // Older records can have approved result sets while the specimen remained
        // in processing because initial submission did not advance specimen status.
        var reportGenerated = specimens.transition(processing.id(), "report-generated",
                processing.version(), "legacy-report-generated", "");
        assertEquals("report_generated", reportGenerated.status());
    }

}
