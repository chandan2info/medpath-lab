package com.medpath.lis.auth;

import tools.jackson.databind.json.JsonMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;

class LocalUserStoreTest {

    @TempDir
    Path tempDir;

    @Test
    void createsOnlyOneInitialAdministratorAndStoresPasswordHash() throws Exception {
        var store = new LocalUserStore(
                JsonMapper.builder().build(),
                new BCryptPasswordEncoder(4),
                tempDir.toString()
        );

        assertThat(store.isInitialSetupRequired()).isTrue();

        MedPathUser admin = store.createInitialAdministrator(
                "LabAdmin", "Lab Administrator", "A-strong-test-password"
        );

        assertThat(admin.username()).isEqualTo("labadmin");
        assertThat(admin.role()).isEqualTo("ADMINISTRATOR");
        assertThat(admin.passwordHash()).isNotEqualTo("A-strong-test-password");
        assertThat(store.authenticate("LABADMIN", "A-strong-test-password")).isPresent();
        assertThat(store.authenticate("labadmin", "wrong-password")).isEmpty();
        assertThat(store.isInitialSetupRequired()).isFalse();

        String persisted = Files.readString(tempDir.resolve("System/security/users.json"));
        assertThat(persisted).doesNotContain("A-strong-test-password");
        assertThat(persisted).contains(admin.passwordHash());
    }
}
