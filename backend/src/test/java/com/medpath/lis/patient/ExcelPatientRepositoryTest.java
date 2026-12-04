package com.medpath.lis.patient;

import com.medpath.lis.patient.domain.model.PatientRegistration;
import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.repository.infrastructure.excel.ExcelPatientRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import static org.junit.jupiter.api.Assertions.*;

class ExcelPatientRepositoryTest {
    @TempDir Path tempDirectory;

    private ExcelPatientRepository repository() { return new ExcelPatientRepository(tempDirectory.toString()); }

    private PatientRegistration request(String mobile) {
        return new PatientRegistration("Asha", "Sharma", "1990-04-12", "female",
                mobile, "asha@example.com", "O+", "Bengaluru");
    }

    @Test
    void createsAndReadsPatientFromWorkbook() {
        ExcelPatientRepository repository = repository();
        Patient created = repository.create(request("9876543210"));
        Patient loaded = repository.findById(created.id()).orElseThrow();
        assertEquals(created.patientCode(), loaded.patientCode());
        assertTrue(created.patientCode().matches("PAT-\\d{6}-\\d{5}"));
        assertEquals("Asha", loaded.givenName());
        assertEquals("O+", loaded.bloodGroup());
        assertEquals("Bengaluru", loaded.address());
        assertEquals(1, loaded.version());
        assertTrue(tempDirectory.resolve("Data/Patients.xlsx").toFile().isFile());
    }

    @Test
    void returnsSamePatientForSameIdempotencyKeyAndRejectsChangedPayload() {
        ExcelPatientRepository repository = repository();
        Patient first = repository.create(request("9876543210"), "patient-key");
        Patient retry = repository.create(request("9876543210"), "patient-key");
        assertEquals(first.id(), retry.id());
        assertThrows(IllegalArgumentException.class, () -> repository.create(request("9876543211"), "patient-key"));
    }

    @Test
    void allowsDifferentFamilyMembersToShareMobileNumber() {
        ExcelPatientRepository repository = repository();
        Patient first = repository.create(request("9876543210"));
        PatientRegistration familyMember = new PatientRegistration("Riya", "Sharma", "2018-09-03",
                "female", "9876543210", "", "Unknown", "Bengaluru");
        Patient second = repository.create(familyMember);
        assertNotEquals(first.id(), second.id());
        assertEquals(first.mobile(), second.mobile());
        assertEquals(2, repository.findAll().size());
    }

    @Test
    void allowsFamilyMembersToRetainSharedMobileWhenUpdatingPatient() {
        ExcelPatientRepository repository = repository();
        Patient first = repository.create(request("9876543210"));
        Patient second = repository.create(new PatientRegistration("Riya", "Sharma", "2018-09-03",
                "female", "9876543211", "", "Unknown", "Bengaluru"));
        Patient updated = repository.update(second.id(),
                new PatientRegistration("Riya", "Sharma", "2018-09-03", "female",
                        "9876543210", "", "Unknown", "Bengaluru"), second.version()).orElseThrow();
        assertEquals(first.mobile(), updated.mobile());
    }

    @Test
    void updatesPatientWithExpectedVersion() {
        ExcelPatientRepository repository = repository();
        Patient created = repository.create(request("9876543210"));
        Patient updated = repository.update(created.id(),
                new PatientRegistration("Asha", "Verma", "1990-04-12", "female",
                        "9876543210", "asha@example.com", "O+", "Whitefield"),
                created.version()).orElseThrow();
        assertEquals("Verma", updated.familyName());
        assertEquals("Whitefield", updated.address());
        assertEquals(2, updated.version());
        assertThrows(ExcelPatientRepository.StalePatientVersionException.class,
                () -> repository.update(created.id(), request("9876543210"), created.version()));
    }
}
