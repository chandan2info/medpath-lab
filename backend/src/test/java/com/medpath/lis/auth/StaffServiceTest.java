package com.medpath.lis.auth;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.auth.repository.infrastructure.json.JsonFileUserRepository;
import com.medpath.lis.auth.security.LocalTokenService;
import com.medpath.lis.auth.service.impl.StaffServiceImpl;
import com.medpath.lis.auth.validation.PasswordPolicyValidator;
import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.server.ResponseStatusException;

import java.nio.file.Path;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class StaffServiceTest {
    @TempDir
    Path tempDir;

    private JsonFileUserRepository repository() {
        return new JsonFileUserRepository(JsonMapper.builder().build(), tempDir.toString());
    }

    private StaffServiceImpl service(JsonFileUserRepository repository) {
        return new StaffServiceImpl(repository, new BCryptPasswordEncoder(4),
                new PasswordPolicyValidator(), new LocalTokenService());
    }

    @Test
    void createsStaffWithNormalizedUsernameAndHashedPassword() {
        var repository = repository();
        var service = service(repository);

        MedPathUser created = service.create("LabTech", "Lab Technician",
                "A-strong-test-password", "LAB_TECHNICIAN");

        assertThat(created.username()).isEqualTo("labtech");
        assertThat(created.enabled()).isTrue();
        assertThat(created.passwordHash()).isNotEqualTo("A-strong-test-password");
        assertThat(repository.findAll()).containsExactly(created);
    }

    @Test
    void rejectsDuplicateUsernameAndUnsupportedRole() {
        var repository = repository();
        var service = service(repository);
        service.create("LabTech", "Lab Technician", "A-strong-test-password", "LAB_TECHNICIAN");

        assertThatThrownBy(() -> service.create("LABTECH", "Duplicate",
                "Another-strong-password", "LAB_TECHNICIAN"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(exception -> assertThat(((ResponseStatusException) exception).getStatusCode()).isEqualTo(HttpStatus.CONFLICT));

        assertThatThrownBy(() -> service.create("other", "Other",
                "Another-strong-password", "SUPERUSER"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(exception -> assertThat(((ResponseStatusException) exception).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void preventsDisablingOrDemotingTheLastEnabledAdministrator() {
        var repository = repository();
        UUID id = UUID.randomUUID();
        MedPathUser admin = new MedPathUser(id, "admin", "Administrator",
                "ADMINISTRATOR", "hash", true);
        repository.saveAll(List.of(admin));
        var service = service(repository);

        assertThatThrownBy(() -> service.updateStatus(id, false, admin))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("409");

        assertThatThrownBy(() -> service.updateRole(id, "RECEPTIONIST", admin))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("409");
    }

    @Test
    void revokesExistingSessionsWhenStaffAccountIsDisabled() {
        var repository = repository();
        UUID id = UUID.randomUUID();
        MedPathUser admin = new MedPathUser(UUID.randomUUID(), "admin", "Administrator",
                "ADMINISTRATOR", "hash", true);
        MedPathUser staff = new MedPathUser(id, "tech", "Technician",
                "LAB_TECHNICIAN", "hash", true);
        repository.saveAll(List.of(admin, staff));
        var tokenService = new LocalTokenService();
        String token = tokenService.issue(staff);
        var service = new StaffServiceImpl(repository, new BCryptPasswordEncoder(4),
                new PasswordPolicyValidator(), tokenService);

        service.updateStatus(id, false, admin);

        assertThat(tokenService.authenticate(token)).isEmpty();
        assertThat(repository.findAll().stream().filter(user -> user.id().equals(id)).findFirst().orElseThrow().enabled())
                .isFalse();
    }
}
