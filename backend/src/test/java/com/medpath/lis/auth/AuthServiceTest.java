package com.medpath.lis.auth;

import com.medpath.lis.auth.repository.infrastructure.json.JsonFileUserRepository;
import com.medpath.lis.auth.service.AuthService;
import com.medpath.lis.auth.service.impl.AuthServiceImpl;
import com.medpath.lis.auth.security.LocalTokenService;
import com.medpath.lis.auth.security.LoginAttemptTracker;

import com.medpath.lis.common.exception.InitialSetupAlreadyCompletedException;
import com.medpath.lis.common.exception.InvalidCredentialsException;
import com.medpath.lis.auth.validation.PasswordPolicyValidator;
import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AuthServiceTest {
    @TempDir
    Path tempDir;

    @Test
    void createsAdministratorHashesPasswordAndCanAuthenticateAfterRepositoryReload() throws Exception {
        var mapper = JsonMapper.builder().build();
        var repository = new JsonFileUserRepository(mapper, tempDir.toString());
        var service = new AuthServiceImpl(repository, new BCryptPasswordEncoder(4),
                new PasswordPolicyValidator(), new LocalTokenService(), new LoginAttemptTracker());

        assertThat(service.isInitialSetupRequired()).isTrue();

        AuthService.AuthSession created = service.setupInitialAdministrator(
                "LabAdmin", "Lab Administrator", "A-strong-test-password");

        assertThat(created.username()).isEqualTo("labadmin");
        assertThat(created.role()).isEqualTo("ADMINISTRATOR");
        assertThat(created.accessToken()).isNotBlank();
        var profile = service.currentUser(repository.findAll().getFirst());
        assertThat(profile.permissions()).contains("STAFF_MANAGE", "RESULT_VALIDATE", "REPORT_DISPATCH");
        assertThat(service.isInitialSetupRequired()).isFalse();

        String persisted = Files.readString(tempDir.resolve("System/security/users.json"));
        assertThat(persisted).doesNotContain("A-strong-test-password");

        var reloadedRepository = new JsonFileUserRepository(mapper, tempDir.toString());
        var reloadedService = new AuthServiceImpl(reloadedRepository, new BCryptPasswordEncoder(4),
                new PasswordPolicyValidator(), new LocalTokenService(), new LoginAttemptTracker());

        assertThat(reloadedService.login("LABADMIN", "A-strong-test-password").username()).isEqualTo("labadmin");
        assertThatThrownBy(() -> reloadedService.login("labadmin", "wrong-password"))
                .isInstanceOf(InvalidCredentialsException.class);
    }

    @Test
    void rejectsSecondInitialAdministrator() {
        var repository = new JsonFileUserRepository(JsonMapper.builder().build(), tempDir.toString());
        var service = new AuthServiceImpl(repository, new BCryptPasswordEncoder(4),
                new PasswordPolicyValidator(), new LocalTokenService(), new LoginAttemptTracker());
        service.setupInitialAdministrator("LabAdmin", "Lab Administrator", "A-strong-test-password");

        assertThatThrownBy(() -> service.setupInitialAdministrator(
                "second", "Second Admin", "Another-strong-password"))
                .isInstanceOf(InitialSetupAlreadyCompletedException.class);
    }

    @Test
    void temporarilyLocksLoginAfterFiveConsecutiveFailures() {
        var repository = new JsonFileUserRepository(JsonMapper.builder().build(), tempDir.toString());
        var service = new AuthServiceImpl(repository, new BCryptPasswordEncoder(4),
                new PasswordPolicyValidator(), new LocalTokenService(), new LoginAttemptTracker());
        service.setupInitialAdministrator("LabAdmin", "Lab Administrator", "A-strong-test-password");

        for (int attempt = 0; attempt < 5; attempt++) {
            assertThatThrownBy(() -> service.login("labadmin", "wrong-password"))
                    .isInstanceOf(InvalidCredentialsException.class);
        }

        assertThatThrownBy(() -> service.login("labadmin", "A-strong-test-password"))
                .isInstanceOf(InvalidCredentialsException.class);
    }

    @Test
    void rejectsPasswordsThatExceedBcryptUtf8ByteLimit() {
        var repository = new JsonFileUserRepository(JsonMapper.builder().build(), tempDir.toString());
        var service = new AuthServiceImpl(repository, new BCryptPasswordEncoder(4),
                new PasswordPolicyValidator(), new LocalTokenService(), new LoginAttemptTracker());

        assertThatThrownBy(() -> service.setupInitialAdministrator(
                "LabAdmin", "Lab Administrator", "é".repeat(40)))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
