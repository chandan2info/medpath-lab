package com.medpath.lis.patient;

import com.medpath.lis.patient.domain.model.Patient;
import com.medpath.lis.patient.repository.PatientRepository;
import com.medpath.lis.patient.service.impl.PatientServiceImpl;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class PatientServiceImplTest {
    @Test
    void findsExactIdentityMatchesWithoutTreatingMobileAsUnique() {
        PatientRepository repository = mock(PatientRepository.class);
        PatientServiceImpl service = new PatientServiceImpl(repository);
        Patient matching = new Patient("patient-1", "PAT-00001", "Asha", "Sharma",
                "1990-04-12", "female", "9876543210", "", "Unknown", "", 1);
        Patient differentDob = new Patient("patient-2", "PAT-00002", "Asha", "Sharma",
                "1991-04-12", "female", "9876543210", "", "Unknown", "", 1);
        Patient differentName = new Patient("patient-3", "PAT-00003", "Riya", "Sharma",
                "1990-04-12", "female", "9876543210", "", "Unknown", "", 1);
        when(repository.findAll()).thenReturn(List.of(matching, differentDob, differentName));

        List<Patient> candidates = service.findDuplicateCandidates(
                " Asha ", "SHARMA", "1990-04-12", "female", "");

        assertEquals(List.of(matching), candidates);
    }

    @Test
    void excludesTheCurrentPatientWhenCheckingAnEdit() {
        PatientRepository repository = mock(PatientRepository.class);
        PatientServiceImpl service = new PatientServiceImpl(repository);
        Patient current = new Patient("patient-1", "PAT-00001", "Asha", "Sharma",
                "1990-04-12", "female", "9876543210", "", "Unknown", "", 1);
        when(repository.findAll()).thenReturn(List.of(current));

        assertEquals(List.of(), service.findDuplicateCandidates(
                "Asha", "Sharma", "1990-04-12", "female", "patient-1"));
    }
}
