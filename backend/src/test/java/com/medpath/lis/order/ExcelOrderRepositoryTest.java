package com.medpath.lis.order;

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

class ExcelOrderRepositoryTest {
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

    private ExcelOrderRepository repository() throws Exception {
        createTestMaster();
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new PatientRegistration("Asha","Sharma","1990-04-12","female",
                "9876543210","asha@example.com","O+","Bengaluru"));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new VisitRegistration(patient.id(),"Walk-in","Self / Walk-in","Unknown",
                "At lab counter","","","","","",""));
        return new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));
    }

    @Test
    void calculatesPricesFromWorkbookCatalogAndPersistsOrder() throws Exception {
        createTestMaster();
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new PatientRegistration("Asha","Sharma","1990-04-12","female",
                "9876543210","asha@example.com","O+","Bengaluru"));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new VisitRegistration(patient.id(),"Walk-in","Self / Walk-in","Unknown",
                "At lab counter","","","","","",""));
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits, catalog);

        var order = orders.create(new OrderPlacement(visit.id(), List.of("CBC","ESR"), "routine", 5000));

        assertEquals(28000, order.subtotalPaise());
        assertEquals(5000, order.discountPaise());
        assertEquals(23000, order.totalPaise());
        assertEquals(patient.id(), order.patientId());
        assertTrue(order.orderCode().matches("ORD-\\d{6}-\\d{5}"));
        assertEquals(order.id(), orders.findByVisitId(visit.id()).getFirst().id());
        assertTrue(tempDirectory.resolve("Data/Test_Orders.xlsx").toFile().isFile());
    }

    @Test
    void reusesOrderForSameIdempotencyKeyAndRejectsChangedPayload() throws Exception {
        createTestMaster();
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new PatientRegistration("Asha","Sharma","1990-04-12","female",
                "9876543210","","",""));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new VisitRegistration(patient.id(),"Walk-in","","","At lab counter",
                "","","","","",""));
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));
        OrderPlacement request = new OrderPlacement(visit.id(), List.of("CBC"), "routine", 0);

        var first = orders.create(request, "order-key");
        var retry = orders.create(request, "order-key");

        assertEquals(first.id(), retry.id());
        assertThrows(ExcelOrderRepository.InvalidOrderException.class, () -> orders.create(
                new OrderPlacement(visit.id(), List.of("ESR"), "routine", 0), "order-key"));
    }

    @Test
    void rejectsDiscountAboveCatalogSubtotal() throws Exception {
        createTestMaster();
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new PatientRegistration("Asha","Sharma","1990-04-12","female",
                "9876543210","asha@example.com","O+","Bengaluru"));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new VisitRegistration(patient.id(),"Walk-in","Self / Walk-in","Unknown",
                "At lab counter","","","","","",""));
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));

        assertThrows(ExcelOrderRepository.InvalidOrderException.class,
                () -> orders.create(new OrderPlacement(visit.id(), List.of("CBC"), "routine", 20001)));
    }
    
    @Test
    void persistsUpdatesConfirmsCancelsAndDeletesExcelDrafts() throws Exception {
        createTestMaster();
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new PatientRegistration("Asha","Sharma","1990-04-12","female",
                "9876543210","","",""));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new VisitRegistration(patient.id(),"Walk-in","","","At lab counter",
                "","","","","",""));
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));

        var draft = orders.createDraft(new OrderPlacement(visit.id(), List.of("CBC"), "routine", 0), "draft-create");
        assertEquals("draft", draft.status());
        var updated = orders.updateDraft(draft.id(),
                new OrderPlacement(visit.id(), List.of("CBC", "ESR"), "urgent", 1000), draft.version(), "draft-update");
        assertEquals(2, updated.testIds().size());
        assertEquals(2, updated.version());

        var confirmed = orders.changeStatus(updated.id(), "placed", updated.version(), "draft-confirm", "");
        assertEquals("placed", confirmed.status());
        var cancelled = orders.changeStatus(confirmed.id(), "cancelled", confirmed.version(), "draft-cancel", "Patient requested cancellation");
        assertEquals("cancelled", cancelled.status());
        assertTrue(orders.findById(cancelled.id()).isPresent());
    }

    @Test
    void deletesOnlyDraftOrdersAndChecksVersion() throws Exception {
        createTestMaster();
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new PatientRegistration("Asha","Sharma","1990-04-12","female",
                "9876543210","","",""));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new VisitRegistration(patient.id(),"Walk-in","","","At lab counter",
                "","","","","",""));
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));

        var draft = orders.createDraft(new OrderPlacement(visit.id(), List.of("CBC"), "routine", 0), "draft-delete");
        assertThrows(ExcelOrderRepository.InvalidOrderException.class,
                () -> orders.deleteDraft(draft.id(), draft.version() + 1));
        assertTrue(orders.deleteDraft(draft.id(), draft.version()));
        assertTrue(orders.findById(draft.id()).isEmpty());
    }



    @Test
    void usageSourceIncludesOnlyPlacedOrdersAndExcludesDraftsAndCancelledOrders() throws Exception {
        createTestMaster();
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new PatientRegistration("Asha","Sharma","1990-04-12","female",
                "9876543210","","",""));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new VisitRegistration(patient.id(),"Walk-in","","","At lab counter",
                "","","","","",""));
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));

        var placed = orders.create(new OrderPlacement(visit.id(), List.of("CBC", "ESR"), "routine", 0), "usage-placed");
        orders.createDraft(new OrderPlacement(visit.id(), List.of("KFT"), "routine", 0), "usage-draft");
        orders.changeStatus(placed.id(), "cancelled", placed.version(), "usage-cancel", "Cancelled by operator");

        assertTrue(orders.findAllPlaced().isEmpty());
        orders.create(new OrderPlacement(visit.id(), List.of("CBC", "ESR"), "routine", 0), "usage-placed-2");
        assertEquals(1, orders.findAllPlaced().size());
    }


}
