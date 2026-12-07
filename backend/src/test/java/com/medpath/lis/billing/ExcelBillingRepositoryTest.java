package com.medpath.lis.billing;

import com.medpath.lis.billing.domain.model.PaymentRecording;
import com.medpath.lis.billing.repository.infrastructure.excel.ExcelBillingRepository;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestCatalogRepository;
import com.medpath.lis.order.domain.model.OrderPlacement;
import com.medpath.lis.order.repository.infrastructure.excel.ExcelOrderRepository;
import com.medpath.lis.patient.domain.model.PatientRegistration;
import com.medpath.lis.patient.repository.infrastructure.excel.ExcelPatientRepository;
import com.medpath.lis.visit.domain.model.VisitRegistration;
import com.medpath.lis.visit.repository.infrastructure.excel.ExcelVisitRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class ExcelBillingRepositoryTest {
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

    private ExcelBillingRepository repository() throws Exception {
        createTestMaster();
        createTestPackageMaster();
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new PatientRegistration("Asha","Sharma","1990-04-12","female",
                "9876543210","asha@example.com","O+","Bengaluru"));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new VisitRegistration(patient.id(),"Walk-in","Self / Walk-in","Unknown",
                "At lab counter","","","","","",""));
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));
        orders.create(new OrderPlacement(visit.id(), List.of("CBC","ESR"), "routine", 0));
        return new ExcelBillingRepository(tempDirectory.toString(), orders);
    }

    @Test
    void issuesOneInvoicePerOrderAndRecordsPartialThenFinalPayment() throws Exception {
        createTestMaster();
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
        assertTrue(invoice.invoiceNumber().matches("INV-\\d{4}-\\d{5}"));
        assertEquals(invoice.id(), billing.issueInvoice(order.id()).id());

        var partial = billing.recordPayment(invoice.id(), new PaymentRecording(10000,"cash","cash-001"),"pay-key-1");
        assertEquals(10000, partial.paidPaise());
        assertEquals(18000, partial.balancePaise());
        assertEquals("partial", partial.status());

        var retry = billing.recordPayment(invoice.id(), new PaymentRecording(10000,"cash","cash-001"),"pay-key-1");
        assertEquals(partial.version(), retry.version());
        assertEquals(1, billing.paymentHistory(invoice.id()).size());
        String firstPaymentReference = billing.paymentHistory(invoice.id()).getFirst().paymentReference();
        assertTrue(firstPaymentReference.matches("PAY-\\d{4}-\\d{5}"));

        var paid = billing.recordPayment(invoice.id(), new PaymentRecording(18000,"upi","upi-002"),"pay-key-2");
        assertEquals(0, paid.balancePaise());
        assertEquals("paid", paid.status());
        assertEquals(2, billing.paymentHistory(invoice.id()).size());
        assertNotEquals(firstPaymentReference, billing.paymentHistory(invoice.id()).get(1).paymentReference());
        assertTrue(tempDirectory.resolve("Data/Billing.xlsx").toFile().isFile());
        assertEquals(1, billing.findAllInvoices().size());
        assertEquals(invoice.id(), billing.findAllInvoices().getFirst().id());
    }


    @Test
    void migratesLegacyPaymentsToStableBusinessReferencesAfterClosingWorkbook() throws Exception {
        createTestMaster();
        ExcelBillingRepository billing = repository();
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.findAll().getFirst();
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.findByPatientId(patient.id()).getFirst();
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));
        var order = orders.findByVisitId(visit.id()).getFirst();
        var invoice = billing.issueInvoice(order.id());
        billing.recordPayment(invoice.id(), new PaymentRecording(10000, "cash", "legacy-payment"),
                "legacy-payment-key");

        Path workbookPath = tempDirectory.resolve("Data/Billing.xlsx");
        byte[] legacyWorkbook;
        try (java.io.InputStream input = java.nio.file.Files.newInputStream(workbookPath);
             org.apache.poi.xssf.usermodel.XSSFWorkbook workbook = new org.apache.poi.xssf.usermodel.XSSFWorkbook(input)) {
            var paymentSheet = workbook.getSheet("Payments");
            paymentSheet.getRow(0).getCell(8).setCellValue("");
            paymentSheet.getRow(1).getCell(8).setCellValue("");
            try (java.io.ByteArrayOutputStream output = new java.io.ByteArrayOutputStream()) {
                workbook.write(output);
                legacyWorkbook = output.toByteArray();
            }
        }
        java.nio.file.Files.write(workbookPath, legacyWorkbook);

        ExcelBillingRepository migrated = new ExcelBillingRepository(tempDirectory.toString(), orders);
        String paymentReference = migrated.paymentHistory(invoice.id()).getFirst().paymentReference();

        assertTrue(paymentReference.matches("PAY-\\d{4}-\\d{5}"));
        assertEquals(paymentReference,
                new ExcelBillingRepository(tempDirectory.toString(), orders)
                        .paymentHistory(invoice.id()).getFirst().paymentReference());
    }

    @Test
    void rejectsOverpaymentAndUnknownPaymentMethod() throws Exception {
        createTestMaster();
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
                () -> billing.recordPayment(invoice.id(), new PaymentRecording(28001,"cash",""),"overpay"));
        assertThrows(ExcelBillingRepository.InvalidPaymentException.class,
                () -> billing.recordPayment(invoice.id(), new PaymentRecording(100,"crypto",""),"bad-method"));
    }
}
