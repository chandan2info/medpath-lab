package com.medpath.lis.auth;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.auth.repository.infrastructure.json.JsonFileUserRepository;
import com.medpath.lis.auth.security.LocalTokenService;
import com.medpath.lis.auth.service.impl.StaffServiceImpl;
import com.medpath.lis.auth.validation.PasswordPolicyValidator;
import com.medpath.lis.settings.repository.infrastructure.json.JsonOperatingModeSettingsRepository;
import com.medpath.lis.settings.service.OperatingModeService;
import com.medpath.lis.settings.service.impl.OperatingModeServiceImpl;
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
    @TempDir Path tempDir;

    private JsonFileUserRepository repository() {
        return new JsonFileUserRepository(JsonMapper.builder().build(), tempDir.toString());
    }

    private OperatingModeService mode(LocalTokenService tokens) {
        return new OperatingModeServiceImpl(
                new JsonOperatingModeSettingsRepository(JsonMapper.builder().build(), tempDir.toString()), tokens);
    }

    private StaffServiceImpl service(JsonFileUserRepository repository, LocalTokenService tokens) {
        OperatingModeService mode = mode(tokens);
        mode.setMultiStaffEnabled(true, "test-admin");
        return new StaffServiceImpl(repository, new BCryptPasswordEncoder(4),
                new PasswordPolicyValidator(), tokens, mode);
    }

    @Test
    void createsStaffWithNormalizedUsernameAndHashedPassword() {
        var repository = repository();
        MedPathUser created = service(repository, new LocalTokenService()).create(
                "LabTech", "Lab Technician", "A-strong-test-password", "LAB_TECHNICIAN");
        assertThat(created.username()).isEqualTo("labtech");
        assertThat(created.staffCode()).isEqualTo("STF-00001");
        assertThat(created.enabled()).isTrue();
        assertThat(created.passwordHash()).isNotEqualTo("A-strong-test-password");
        assertThat(repository.findAll()).containsExactly(created);
    }


    @Test
    void preservesStaffCodeWhenRoleStatusAndPasswordAreUpdated() {
        var repository = repository();
        var tokens = new LocalTokenService();
        var service = service(repository, tokens);
        MedPathUser staff = service.create("tech", "Technician", "A-strong-test-password", "LAB_TECHNICIAN");
        MedPathUser actor = new MedPathUser(UUID.randomUUID(), "STF-99999", "admin",
                "Administrator", "ADMINISTRATOR", "hash", true);

        service.updateRole(staff.id(), "RECEPTIONIST", actor);
        assertThat(repository.findAll().getFirst().staffCode()).isEqualTo("STF-00001");

        service.updateStatus(staff.id(), false, actor);
        assertThat(repository.findAll().getFirst().staffCode()).isEqualTo("STF-00001");

        service.resetPassword(staff.id(), "Another-strong-password", actor);
        assertThat(repository.findAll().getFirst().staffCode()).isEqualTo("STF-00001");
    }

    @Test
    void rejectsDuplicateUsernameAndUnsupportedRole() {
        var repository = repository();
        var service = service(repository, new LocalTokenService());
        service.create("LabTech", "Lab Technician", "A-strong-test-password", "LAB_TECHNICIAN");
        assertThatThrownBy(() -> service.create("LABTECH", "Duplicate",
                "Another-strong-password", "LAB_TECHNICIAN"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(exception -> assertThat(((ResponseStatusException) exception).getStatusCode())
                        .isEqualTo(HttpStatus.CONFLICT));
        assertThatThrownBy(() -> service.create("other", "Other",
                "Another-strong-password", "SUPERUSER"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(exception -> assertThat(((ResponseStatusException) exception).getStatusCode())
                        .isEqualTo(HttpStatus.BAD_REQUEST));
    }

    @Test
    void preventsDisablingOrDemotingTheLastEnabledAdministrator() {
        var repository = repository();
        UUID id = UUID.randomUUID();
        MedPathUser admin = new MedPathUser(id, "admin", "Administrator", "ADMINISTRATOR", "hash", true);
        repository.saveAll(List.of(admin));
        var service = service(repository, new LocalTokenService());
        assertThatThrownBy(() -> service.updateStatus(id, false, admin))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("409");
        assertThatThrownBy(() -> service.updateRole(id, "RECEPTIONIST", admin))
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("409");
    }

    @Test
    void disablingMultiStaffModeBlocksStaffManagementWithoutDeletingAccountsAndCanBeReenabled() {
        var repository = repository();
        var tokens = new LocalTokenService();
        var mode = mode(tokens);
        mode.setMultiStaffEnabled(true, "admin");
        var service = new StaffServiceImpl(repository, new BCryptPasswordEncoder(4),
                new PasswordPolicyValidator(), tokens, mode);
        MedPathUser staff = service.create("tech", "Technician", "A-strong-test-password", "LAB_TECHNICIAN");

        mode.setMultiStaffEnabled(false, "admin");
        assertThat(repository.findAll()).contains(staff);
        assertThatThrownBy(service::findAll)
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(exception -> assertThat(((ResponseStatusException) exception).getStatusCode())
                        .isEqualTo(HttpStatus.CONFLICT));

        mode.setMultiStaffEnabled(true, "admin");
        assertThat(service.findAll()).containsExactly(staff);
    }

    @Test
    void revokesExistingStaffSessionsWhenMultiStaffModeIsDisabled() {
        var repository = repository();
        var tokens = new LocalTokenService();
        var mode = mode(tokens);
        mode.setMultiStaffEnabled(true, "admin");
        MedPathUser staff = new StaffServiceImpl(repository, new BCryptPasswordEncoder(4),
                new PasswordPolicyValidator(), tokens, mode)
                .create("tech", "Technician", "A-strong-test-password", "LAB_TECHNICIAN");
        String token = tokens.issue(staff);

        mode.setMultiStaffEnabled(false, "admin");

        assertThat(tokens.authenticate(token)).isEmpty();
        assertThat(repository.findAll()).contains(staff);
    }
}
