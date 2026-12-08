package com.medpath.lis.settings;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.auth.security.LocalTokenService;
import com.medpath.lis.common.exception.UserStorageException;
import com.medpath.lis.settings.domain.model.OperatingModeSettings;
import com.medpath.lis.settings.repository.OperatingModeSettingsRepository;
import com.medpath.lis.settings.repository.infrastructure.json.JsonOperatingModeSettingsRepository;
import com.medpath.lis.settings.service.OperatingModeService;
import com.medpath.lis.settings.service.impl.OperatingModeServiceImpl;
import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OperatingModeServiceTest {
    @TempDir
    Path tempDir;

    @Test
    void defaultsToSingleOperatorAndPersistsRuntimeSwitchAcrossReload() {
        var mapper = JsonMapper.builder().build();
        var tokens = new LocalTokenService();
        var repository = new JsonOperatingModeSettingsRepository(mapper, tempDir.toString());
        var service = new OperatingModeServiceImpl(repository, tokens);

        assertThat(service.isMultiStaffEnabled()).isFalse();
        service.setMultiStaffEnabled(true, "admin");
        assertThat(Files.exists(tempDir.resolve("System/settings.json"))).isTrue();

        var reloaded = new OperatingModeServiceImpl(
                new JsonOperatingModeSettingsRepository(mapper, tempDir.toString()), new LocalTokenService());
        assertThat(reloaded.isMultiStaffEnabled()).isTrue();
        reloaded.setMultiStaffEnabled(false, "admin");

        var finalReload = new OperatingModeServiceImpl(
                new JsonOperatingModeSettingsRepository(mapper, tempDir.toString()), new LocalTokenService());
        assertThat(finalReload.isMultiStaffEnabled()).isFalse();
    }

    @Test
    void disablingModeRevokesNonAdministratorSessionsButPreservesAdministratorSessions() {
        var tokens = new LocalTokenService();
        var mode = new OperatingModeServiceImpl(
                new JsonOperatingModeSettingsRepository(JsonMapper.builder().build(), tempDir.toString()), tokens);
        mode.setMultiStaffEnabled(true, "admin");
        var admin = new MedPathUser(UUID.randomUUID(), "admin", "Admin", "ADMINISTRATOR", "hash", true);
        var staff = new MedPathUser(UUID.randomUUID(), "tech", "Tech", "LAB_TECHNICIAN", "hash", true);
        String adminToken = tokens.issue(admin);
        String staffToken = tokens.issue(staff);

        mode.setMultiStaffEnabled(false, "admin");

        assertThat(tokens.authenticate(adminToken)).contains(admin);
        assertThat(tokens.authenticate(staffToken)).isEmpty();
    }

    @Test
    void sessionTimeoutIsPersistedAndAppliedToBackendTokenValidation() {
        var mapper = JsonMapper.builder().build();
        var tokens = new LocalTokenService();
        var service = new OperatingModeServiceImpl(
                new JsonOperatingModeSettingsRepository(mapper, tempDir.toString()), tokens);

        assertThat(service.current().idleTimeoutMinutes()).isEqualTo(30);
        assertThat(tokens.idleTimeoutSeconds()).isEqualTo(1800L);

        service.setIdleTimeoutMinutes(15, "admin");

        assertThat(service.current().idleTimeoutMinutes()).isEqualTo(15);
        assertThat(tokens.idleTimeoutSeconds()).isEqualTo(900L);
        var reloaded = new JsonOperatingModeSettingsRepository(mapper, tempDir.toString());
        assertThat(reloaded.load().idleTimeoutMinutes()).isEqualTo(15);
    }


    @Test
    void globalTimeoutCanBeDisabledAndReenabledWithoutLosingTheSelectedDuration() {
        var mapper = JsonMapper.builder().build();
        var tokens = new LocalTokenService();
        var repository = new JsonOperatingModeSettingsRepository(mapper, tempDir.toString());
        var service = new OperatingModeServiceImpl(repository, tokens);

        service.setSessionTimeoutPolicy(false, 10, "admin");

        assertThat(service.current().idleTimeoutEnabled()).isFalse();
        assertThat(service.current().idleTimeoutMinutes()).isEqualTo(10);
        assertThat(tokens.idleTimeoutEnabled()).isFalse();
        assertThat(tokens.idleTimeoutSeconds()).isEqualTo(600L);

        service.setSessionTimeoutPolicy(true, 10, "admin");

        assertThat(service.current().idleTimeoutEnabled()).isTrue();
        assertThat(tokens.idleTimeoutEnabled()).isTrue();
        assertThat(new JsonOperatingModeSettingsRepository(mapper, tempDir.toString()).load().idleTimeoutEnabled()).isTrue();
    }

    @Test
    void olderSettingsWithoutEnabledFlagRemainEnabledByDefault() throws Exception {
        Path systemDirectory = tempDir.resolve("System");
        Files.createDirectories(systemDirectory);
        Files.writeString(systemDirectory.resolve("settings.json"),
                "{\"schemaVersion\":1,\"multiStaffEnabled\":false,\"idleTimeoutMinutes\":15}");

        var settings = new JsonOperatingModeSettingsRepository(JsonMapper.builder().build(), tempDir.toString()).load();

        assertThat(settings.idleTimeoutEnabled()).isTrue();
        assertThat(settings.idleTimeoutMinutes()).isEqualTo(15);
    }

    @Test
    void failedSettingsWriteKeepsPreviousEffectiveMode() {
        OperatingModeSettings initial = OperatingModeSettings.defaults();
        OperatingModeSettingsRepository failingRepository = new OperatingModeSettingsRepository() {
            @Override
            public OperatingModeSettings load() {
                return initial;
            }

            @Override
            public void save(OperatingModeSettings settings) {
                throw new UserStorageException("Simulated settings write failure.",
                        new IllegalStateException("Storage unavailable."));
            }
        };
        var service = new OperatingModeServiceImpl(failingRepository, new LocalTokenService());

        assertThatThrownBy(() -> service.setMultiStaffEnabled(true, "admin"))
                .isInstanceOf(UserStorageException.class)
                .hasMessage("Simulated settings write failure.");
        assertThat(service.isMultiStaffEnabled()).isFalse();
    }
}
