package com.medpath.lis.patient;

import com.medpath.lis.patient.model.CreatePatientRequest;
import com.medpath.lis.patient.model.PatientDto;
import com.medpath.lis.patient.repository.ExcelPatientRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class ExcelPatientRepositoryTest {
    @TempDir
    Path tempDirectory;

    private ExcelPatientRepository repository() {
        return new ExcelPatientRepository(tempDirectory.toString());
    }

    private CreatePatientRequest request(String mobile) {
        return new CreatePatientRequest("Asha", "Sharma", "1990-04-12", "female",
                mobile, "asha@example.com", "O+", "Bengaluru");
    }

    @Test
    void createsAndReadsPatientFromWorkbook() {
        ExcelPatientRepository repository = repository();

        PatientDto created = repository.create(request("9876543210"));
        PatientDto loaded = repository.findById(created.id()).orElseThrow();

        assertEquals(created.patientCode(), loaded.patientCode());
        assertEquals("Asha", loaded.givenName());
        assertEquals("O+", loaded.bloodGroup());
        assertEquals("Bengaluru", loaded.address());
        assertEquals(1, loaded.version());
        assertTrue(tempDirectory.resolve("Data/Patients.xlsx").toFile().isFile());
    }

    @Test
    void returnsSamePatientForSameIdempotencyKeyAndRejectsChangedPayload() {
        ExcelPatientRepository repository = repository();
        PatientDto first = repository.create(request("9876543210"), "patient-key");
        PatientDto retry = repository.create(request("9876543210"), "patient-key");

        assertEquals(first.id(), retry.id());
        assertThrows(IllegalArgumentException.class,
                () -> repository.create(request("9876543211"), "patient-key"));
    }

    @Test
    void rejectsDuplicateMobileNumber() {
        ExcelPatientRepository repository = repository();
        repository.create(request("9876543210"));

        assertThrows(ExcelPatientRepository.DuplicatePatientException.class,
                () -> repository.create(request("9876543210")));
    }

    @Test
    void updatesPatientWithExpectedVersion() {
        ExcelPatientRepository repository = repository();
        PatientDto created = repository.create(request("9876543210"));

        PatientDto updated = repository.update(created.id(),
                new CreatePatientRequest("Asha", "Verma", "1990-04-12", "female",
                        "9876543210", "asha@example.com", "O+", "Whitefield"),
                created.version()).orElseThrow();

        assertEquals("Verma", updated.familyName());
        assertEquals("Whitefield", updated.address());
        assertEquals(2, updated.version());
        assertThrows(ExcelPatientRepository.StalePatientVersionException.class,
                () -> repository.update(created.id(), request("9876543210"), created.version()));
    }
}
