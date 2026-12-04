package com.medpath.lis.visit;

import com.medpath.lis.patient.domain.model.PatientRegistration;
import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.repository.infrastructure.excel.ExcelPatientRepository;
import com.medpath.lis.visit.domain.model.VisitRegistration;
import com.medpath.lis.visit.domain.model.Visit;
import com.medpath.lis.visit.repository.infrastructure.excel.ExcelVisitRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class ExcelVisitRepositoryTest {
    @TempDir
    Path tempDirectory;

    @Test
    void createsAndReadsVisitFromWorkbookForExistingPatient() {
        ExcelPatientRepository patientRepository = new ExcelPatientRepository(tempDirectory.toString());
        Patient patient = patientRepository.create(new PatientRegistration(
                "Asha", "Sharma", "1990-04-12", "female", "9876543210",
                "asha@example.com", "O+", "Bengaluru"));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patientRepository);

        Visit created = visits.create(new VisitRegistration(
                patient.id(), "Walk-in", "Self / Walk-in", "Unknown", "At lab counter",
                "Routine check", "", "", "", "", ""));
        var loaded = visits.findByPatientId(patient.id());

        assertEquals(1, loaded.size());
        assertEquals(created.id(), loaded.getFirst().id());
        assertEquals(patient.id(), created.patientId());
        assertTrue(created.visitCode().matches("VIS-\\d{6}-\\d{5}"));
        assertEquals("registered", created.status());
        assertEquals(1, created.version());
        assertTrue(tempDirectory.resolve("Data/Visits.xlsx").toFile().isFile());
    }

    @Test
    void reusesVisitForSameIdempotencyKeyAndRejectsChangedPayload() {
        ExcelPatientRepository patientRepository = new ExcelPatientRepository(tempDirectory.toString());
        Patient patient = patientRepository.create(new PatientRegistration(
                "Asha", "Sharma", "1990-04-12", "female", "9876543210", "", "", ""));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patientRepository);
        VisitRegistration request = new VisitRegistration(patient.id(), "Walk-in", "Self", "Unknown",
                "At lab counter", "Routine", "", "", "", "", "");

        Visit first = visits.create(request, "visit-key");
        Visit retry = visits.create(request, "visit-key");

        assertEquals(first.id(), retry.id());
        assertThrows(IllegalArgumentException.class, () -> visits.create(
                new VisitRegistration(patient.id(), "Appointment", "Self", "Unknown",
                        "At lab counter", "Routine", "", "", "", "", ""), "visit-key"));
    }

    @Test
    void rejectsVisitForUnknownPatient() {
        ExcelPatientRepository patientRepository = new ExcelPatientRepository(tempDirectory.toString());
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patientRepository);

        assertThrows(ExcelVisitRepository.UnknownPatientException.class, () -> visits.create(
                new VisitRegistration("missing-patient", "Walk-in", "", "", "At lab counter",
                        "", "", "", "", "", "")));
    }
}
