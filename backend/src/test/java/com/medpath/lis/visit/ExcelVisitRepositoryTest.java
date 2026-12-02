package com.medpath.lis.visit;

import com.medpath.lis.patient.model.dto.CreatePatientRequest;
import com.medpath.lis.patient.model.dto.PatientDto;
import com.medpath.lis.patient.repository.ExcelPatientRepository;
import com.medpath.lis.visit.model.dto.CreateVisitRequest;
import com.medpath.lis.visit.model.dto.VisitDto;
import com.medpath.lis.visit.repository.ExcelVisitRepository;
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
        PatientDto patient = patientRepository.create(new CreatePatientRequest(
                "Asha", "Sharma", "1990-04-12", "female", "9876543210",
                "asha@example.com", "O+", "Bengaluru"));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patientRepository);

        VisitDto created = visits.create(new CreateVisitRequest(
                patient.id(), "Walk-in", "Self / Walk-in", "Unknown", "At lab counter",
                "Routine check", "", "", "", "", ""));
        var loaded = visits.findByPatientId(patient.id());

        assertEquals(1, loaded.size());
        assertEquals(created.id(), loaded.getFirst().id());
        assertEquals(patient.id(), created.patientId());
        assertEquals("registered", created.status());
        assertEquals(1, created.version());
        assertTrue(tempDirectory.resolve("Data/Visits.xlsx").toFile().isFile());
    }

    @Test
    void reusesVisitForSameIdempotencyKeyAndRejectsChangedPayload() {
        ExcelPatientRepository patientRepository = new ExcelPatientRepository(tempDirectory.toString());
        PatientDto patient = patientRepository.create(new CreatePatientRequest(
                "Asha", "Sharma", "1990-04-12", "female", "9876543210", "", "", ""));
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patientRepository);
        CreateVisitRequest request = new CreateVisitRequest(patient.id(), "Walk-in", "Self", "Unknown",
                "At lab counter", "Routine", "", "", "", "", "");

        VisitDto first = visits.create(request, "visit-key");
        VisitDto retry = visits.create(request, "visit-key");

        assertEquals(first.id(), retry.id());
        assertThrows(IllegalArgumentException.class, () -> visits.create(
                new CreateVisitRequest(patient.id(), "Appointment", "Self", "Unknown",
                        "At lab counter", "Routine", "", "", "", "", ""), "visit-key"));
    }

    @Test
    void rejectsVisitForUnknownPatient() {
        ExcelPatientRepository patientRepository = new ExcelPatientRepository(tempDirectory.toString());
        ExcelVisitRepository visits = new ExcelVisitRepository(tempDirectory.toString(), patientRepository);

        assertThrows(ExcelVisitRepository.UnknownPatientException.class, () -> visits.create(
                new CreateVisitRequest("missing-patient", "Walk-in", "", "", "At lab counter",
                        "", "", "", "", "", "")));
    }
}
