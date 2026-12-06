package com.medpath.lis.common.storage;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.exception.LocalStorageException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class StorageManifestServiceTest {
    @TempDir
    Path temporaryDirectory;

    private StorageManifestService service(Path root) {
        return new StorageManifestService(new StorageProperties(root.toString()), new ObjectMapper());
    }

    @Test
    void createsManifestForNewDataDirectory() throws Exception {
        Path root = temporaryDirectory.resolve("MedPath_Data");

        Path manifest = service(root).initialize();

        assertTrue(Files.isRegularFile(manifest));
        var json = new ObjectMapper().readTree(manifest.toFile());
        assertEquals(StorageManifestService.CURRENT_SCHEMA_VERSION, json.path("schemaVersion").asInt());
        assertEquals("MedPath LIS", json.path("application").asText());
        assertEquals("LOCAL_EXCEL", json.path("storageMode").asText());
    }

    @Test
    void retainsExistingCompatibleManifest() throws Exception {
        Path root = temporaryDirectory.resolve("MedPath_Data");
        Path manifest = root.resolve("System/storage-manifest.json");
        Files.createDirectories(manifest.getParent());
        Files.writeString(manifest, """
                {"application":"MedPath LIS","schemaVersion":1,"createdAt":"2026-12-06T00:00:00Z","storageMode":"LOCAL_EXCEL"}
                """);
        var before = Files.getLastModifiedTime(manifest);

        assertEquals(manifest, service(root).initialize());
        assertEquals(before, Files.getLastModifiedTime(manifest));
    }

    @Test
    void rejectsUnknownFutureSchemaVersionWithoutOverwritingManifest() throws Exception {
        Path root = temporaryDirectory.resolve("MedPath_Data");
        Path manifest = root.resolve("System/storage-manifest.json");
        Files.createDirectories(manifest.getParent());
        String original = """
                {"application":"MedPath LIS","schemaVersion":99}
                """;
        Files.writeString(manifest, original);

        assertThrows(LocalStorageException.class, () -> service(root).initialize());
        assertEquals(original, Files.readString(manifest));
    }

    @Test
    void rejectsMalformedManifest() throws Exception {
        Path root = temporaryDirectory.resolve("MedPath_Data");
        Path manifest = root.resolve("System/storage-manifest.json");
        Files.createDirectories(manifest.getParent());
        Files.writeString(manifest, "{broken");

        assertThrows(LocalStorageException.class, () -> service(root).initialize());
    }
}
