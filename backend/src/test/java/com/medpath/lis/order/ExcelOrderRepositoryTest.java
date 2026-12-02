package com.medpath.lis.order;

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

class ExcelOrderRepositoryTest {
    @TempDir Path tempDirectory;

    private ExcelOrderRepository repository() {
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new CreatePatientRequest("Asha","Sharma","1990-04-12","female",
                "9876543210","asha@example.com","O+","Bengaluru"));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new CreateVisitRequest(patient.id(),"Walk-in","Self / Walk-in","Unknown",
                "At lab counter","","","","","",""));
        return new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));
    }

    @Test
    void calculatesPricesFromWorkbookCatalogAndPersistsOrder() {
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new CreatePatientRequest("Asha","Sharma","1990-04-12","female",
                "9876543210","asha@example.com","O+","Bengaluru"));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new CreateVisitRequest(patient.id(),"Walk-in","Self / Walk-in","Unknown",
                "At lab counter","","","","","",""));
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits, catalog);

        var order = orders.create(new CreateOrderRequest(visit.id(), List.of("CBC","ESR"), "routine", 5000));

        assertEquals(28000, order.subtotalPaise());
        assertEquals(5000, order.discountPaise());
        assertEquals(23000, order.totalPaise());
        assertEquals(patient.id(), order.patientId());
        assertEquals(order.id(), orders.findByVisitId(visit.id()).getFirst().id());
        assertTrue(tempDirectory.resolve("Data/Test_Orders.xlsx").toFile().isFile());
    }

    @Test
    void reusesOrderForSameIdempotencyKeyAndRejectsChangedPayload() {
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new CreatePatientRequest("Asha","Sharma","1990-04-12","female",
                "9876543210","","",""));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new CreateVisitRequest(patient.id(),"Walk-in","","","At lab counter",
                "","","","","",""));
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));
        CreateOrderRequest request = new CreateOrderRequest(visit.id(), List.of("CBC"), "routine", 0);

        var first = orders.create(request, "order-key");
        var retry = orders.create(request, "order-key");

        assertEquals(first.id(), retry.id());
        assertThrows(ExcelOrderRepository.InvalidOrderException.class, () -> orders.create(
                new CreateOrderRequest(visit.id(), List.of("ESR"), "routine", 0), "order-key"));
    }

    @Test
    void rejectsDiscountAboveCatalogSubtotal() {
        ExcelPatientRepository patients = new ExcelPatientRepository(tempDirectory.toString());
        var patient = patients.create(new CreatePatientRequest("Asha","Sharma","1990-04-12","female",
                "9876543210","asha@example.com","O+","Bengaluru"));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patients);
        var visit = visits.create(new CreateVisitRequest(patient.id(),"Walk-in","Self / Walk-in","Unknown",
                "At lab counter","","","","","",""));
        ExcelOrderRepository orders = new ExcelOrderRepository(tempDirectory.toString(), visits,
                new ExcelTestCatalogRepository(tempDirectory.toString()));

        assertThrows(ExcelOrderRepository.InvalidOrderException.class,
                () -> orders.create(new CreateOrderRequest(visit.id(), List.of("CBC"), "routine", 20001)));
    }
}
