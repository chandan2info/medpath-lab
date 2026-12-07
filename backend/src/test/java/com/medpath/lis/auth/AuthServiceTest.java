package com.medpath.lis.auth;

import com.medpath.lis.auth.repository.infrastructure.json.JsonFileUserRepository;
import com.medpath.lis.auth.security.LocalTokenService;
import com.medpath.lis.auth.security.LoginAttemptTracker;
import com.medpath.lis.auth.service.AuthService;
import com.medpath.lis.auth.service.impl.AuthServiceImpl;
import com.medpath.lis.auth.validation.PasswordPolicyValidator;
import com.medpath.lis.common.exception.InitialSetupAlreadyCompletedException;
import com.medpath.lis.common.exception.InvalidCredentialsException;
import com.medpath.lis.settings.repository.infrastructure.json.JsonOperatingModeSettingsRepository;
import com.medpath.lis.settings.service.OperatingModeService;
import com.medpath.lis.settings.service.impl.OperatingModeServiceImpl;
import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AuthServiceTest {
    @TempDir Path tempDir;

    private OperatingModeService mode(JsonMapper mapper, LocalTokenService tokens) {
        return new OperatingModeServiceImpl(new JsonOperatingModeSettingsRepository(mapper, tempDir.toString()), tokens);
    }

    private AuthServiceImpl service(JsonFileUserRepository repository, JsonMapper mapper, LocalTokenService tokens) {
        return new AuthServiceImpl(repository, new BCryptPasswordEncoder(4), new PasswordPolicyValidator(),
                tokens, new LoginAttemptTracker(), mode(mapper, tokens));
    }

    @Test
    void createsAdministratorHashesPasswordAndCanAuthenticateAfterRepositoryReload() throws Exception {
        var mapper = JsonMapper.builder().build();
        var repository = new JsonFileUserRepository(mapper, tempDir.toString());
        var tokens = new LocalTokenService();
        var service = service(repository, mapper, tokens);

        assertThat(service.isInitialSetupRequired()).isTrue();
        AuthService.AuthSession created = service.setupInitialAdministrator(
                "LabAdmin", "Lab Administrator", "A-strong-test-password");

        assertThat(created.username()).isEqualTo("labadmin");
        assertThat(created.role()).isEqualTo("ADMINISTRATOR");
        assertThat(created.accessToken()).isNotBlank();
        var profile = service.currentUser(repository.findAll().getFirst());
        assertThat(profile.permissions()).contains("STAFF_MANAGE", "RESULT_VALIDATE", "REPORT_DISPATCH");
        assertThat(service.isInitialSetupRequired()).isFalse();
        assertThat(Files.readString(tempDir.resolve("System/security/users.json")))
                .doesNotContain("A-strong-test-password");

        var reloadedRepository = new JsonFileUserRepository(mapper, tempDir.toString());
        var reloadedService = service(reloadedRepository, mapper, new LocalTokenService());
        assertThat(reloadedService.login("LABADMIN", "A-strong-test-password").username()).isEqualTo("labadmin");
        assertThatThrownBy(() -> reloadedService.login("labadmin", "wrong-password"))
                .isInstanceOf(InvalidCredentialsException.class);
    }

    @Test
    void rejectsSecondInitialAdministrator() {
        var mapper = JsonMapper.builder().build();
        var repository = new JsonFileUserRepository(mapper, tempDir.toString());
        var service = service(repository, mapper, new LocalTokenService());
        service.setupInitialAdministrator("LabAdmin", "Lab Administrator", "A-strong-test-password");
        assertThatThrownBy(() -> service.setupInitialAdministrator(
                "second", "Second Admin", "Another-strong-password"))
                .isInstanceOf(InitialSetupAlreadyCompletedException.class);
    }

    @Test
    void singleOperatorModeIsDefaultAndRejectsStaffLoginButAllowsAdministrator() {
        var mapper = JsonMapper.builder().build();
        var repository = new JsonFileUserRepository(mapper, tempDir.toString());
        var tokens = new LocalTokenService();
        var settings = mode(mapper, tokens);
        var encoder = new BCryptPasswordEncoder(4);
        service(repository, mapper, tokens).setupInitialAdministrator(
                "LabAdmin", "Lab Administrator", "A-strong-test-password");
        repository.saveAll(java.util.List.of(
                repository.findAll().getFirst(),
                new com.medpath.lis.auth.domain.model.MedPathUser(java.util.UUID.randomUUID(),
                        "tech", "Lab Technician", "LAB_TECHNICIAN",
                        encoder.encode("Another-strong-password"), true)));

        assertThat(settings.isMultiStaffEnabled()).isFalse();
        assertThatThrownBy(() -> service(repository, mapper, tokens)
                .login("tech", "Another-strong-password"))
                .isInstanceOf(InvalidCredentialsException.class);
        assertThat(service(repository, mapper, tokens)
                .login("labadmin", "A-strong-test-password").role()).isEqualTo("ADMINISTRATOR");
    }

    @Test
    void temporarilyLocksLoginAfterFiveConsecutiveFailures() {
        var mapper = JsonMapper.builder().build();
        var repository = new JsonFileUserRepository(mapper, tempDir.toString());
        var service = service(repository, mapper, new LocalTokenService());
        service.setupInitialAdministrator("LabAdmin", "Lab Administrator", "A-strong-test-password");
        for (int attempt = 0; attempt < 5; attempt++) {
            assertThatThrownBy(() -> service.login("labadmin", "wrong-password"))
                    .isInstanceOf(InvalidCredentialsException.class);
        }
        assertThatThrownBy(() -> service.login("labadmin", "A-strong-test-password"))
                .isInstanceOf(InvalidCredentialsException.class);
    }
}
