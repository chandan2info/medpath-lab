package com.medpath.lis.settings.repository.infrastructure.json;

import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.settings.domain.model.CollectionPaymentPolicy;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class JsonCollectionPaymentPolicyRepositoryTest {
    @TempDir
    Path temporaryDirectory;

    private JsonCollectionPaymentPolicyRepository repository(Path root) {
        return new JsonCollectionPaymentPolicyRepository(JsonMapper.builder().build(),
                new StorageProperties(root.toString()));
    }

    @Test
    void savesAndReloadsPolicy() {
        JsonCollectionPaymentPolicyRepository repository = repository(temporaryDirectory);
        CollectionPaymentPolicy expected = CollectionPaymentPolicy.defaults();

        repository.save(expected);

        assertEquals(expected, repository(temporaryDirectory).load());
    }

    @Test
    void rejectsCorruptedJsonInsteadOfSilentlyUsingDefaults() throws IOException {
        Path policyFile = policyFile();
        Files.createDirectories(policyFile.getParent());
        Files.writeString(policyFile, "{ invalid json");

        assertThrows(RuntimeException.class, () -> repository(temporaryDirectory));
    }

    @Test
    void rejectsUnsupportedSchemaVersion() throws IOException {
        Path policyFile = policyFile();
        Files.createDirectories(policyFile.getParent());
        Files.writeString(policyFile, """
                {"schemaVersion":99,"method":"PERCENTAGE","percentage":20,
                 "minimumFloorPaise":10000,"maximumCapPaise":null,
                 "fixedAmountPaise":10000,"slabs":[]}
                """);

        assertThrows(RuntimeException.class, () -> repository(temporaryDirectory));
    }

    @Test
    void rejectsSymbolicLinkPolicyFile() throws IOException {
        Path policyFile = policyFile();
        Files.createDirectories(policyFile.getParent());
        Path externalFile = temporaryDirectory.resolve("external-policy.json");
        Files.writeString(externalFile, "{}");
        try {
            Files.createSymbolicLink(policyFile, externalFile);
        } catch (UnsupportedOperationException | SecurityException exception) {
            org.junit.jupiter.api.Assumptions.abort("Symbolic links are not supported in this test environment.");
        }

        assertThrows(RuntimeException.class, () -> repository(temporaryDirectory));
    }

    @Test
    void failedSaveDoesNotReplaceCachedPolicy() throws IOException {
        // Initialize against a valid, empty storage root so the repository loads
        // its default policy before the storage path is deliberately made invalid.
        JsonCollectionPaymentPolicyRepository repository = repository(temporaryDirectory);
        CollectionPaymentPolicy original = repository.load();

        Path systemPath = temporaryDirectory.resolve("System");
        Files.writeString(systemPath, "not a directory");

        assertThrows(RuntimeException.class, () -> repository.save(CollectionPaymentPolicy.defaults()));
        assertEquals(original, repository.load());
    }

    private Path policyFile() {
        return temporaryDirectory.resolve("System").resolve("collection-payment-policy.json");
    }
}
