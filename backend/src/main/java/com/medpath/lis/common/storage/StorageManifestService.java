package com.medpath.lis.common.storage;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.exception.LocalStorageException;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;

/**
 * Initializes and validates the local storage manifest before application use.
 *
 * <p>The manifest is metadata, not a substitute for validating each workbook.
 * Unknown schema versions fail closed; automatic destructive upgrades are not
 * attempted.</p>
 */
@Component
public class StorageManifestService {
    public static final int CURRENT_SCHEMA_VERSION = 1;
    private static final String MANIFEST_DIRECTORY = "System";
    private static final String MANIFEST_FILE = "storage-manifest.json";

    private final StorageProperties storage;
    private final ObjectMapper objectMapper;

    public StorageManifestService(StorageProperties storage, ObjectMapper objectMapper) {
        this.storage = storage;
        this.objectMapper = objectMapper;
    }

    /**
     * Validates the configured root and creates a manifest for a new or
     * previously unmanifested data directory. Existing manifest versions
     * must match the running application's supported version.
     */
    public Path initialize() {
        try {
            Path root = storage.validateAndPrepareRoot();
            Path systemDirectory = storage.resolve(MANIFEST_DIRECTORY);
            Files.createDirectories(systemDirectory);
            Path manifest = systemDirectory.resolve(MANIFEST_FILE);
            if (Files.notExists(manifest)) {
                writeInitialManifest(manifest, root);
            } else {
                validateManifest(manifest);
            }
            return manifest;
        } catch (IOException | RuntimeException exception) {
            if (exception instanceof LocalStorageException localStorageException) {
                throw localStorageException;
            }
            throw new LocalStorageException("Unable to initialize MedPath local storage. Check the configured data directory and permissions.", exception);
        }
    }

    private void writeInitialManifest(Path manifest, Path root) throws IOException {
        ObjectNode document = objectMapper.createObjectNode();
        document.put("application", "MedPath LIS");
        document.put("schemaVersion", CURRENT_SCHEMA_VERSION);
        document.put("createdAt", Instant.now().toString());
        document.put("dataRoot", root.toString());
        document.put("storageMode", "LOCAL_EXCEL");

        Path temporary = Files.createTempFile(manifest.getParent(), ".storage-manifest-", ".tmp");
        try {
            objectMapper.writerWithDefaultPrettyPrinter().writeValue(temporary.toFile(), document);
            try {
                Files.move(temporary, manifest, StandardCopyOption.ATOMIC_MOVE);
            } catch (java.nio.file.AtomicMoveNotSupportedException exception) {
                Files.move(temporary, manifest);
            }
        } finally {
            Files.deleteIfExists(temporary);
        }
    }

    private void validateManifest(Path manifest) throws IOException {
        JsonNode document = objectMapper.readTree(manifest.toFile());
        JsonNode version = document == null ? null : document.get("schemaVersion");
        if (version == null || !version.canConvertToInt()) {
            throw new IOException("Storage manifest is missing a valid schemaVersion.");
        }
        int actualVersion = version.intValue();
        if (actualVersion != CURRENT_SCHEMA_VERSION) {
            throw new IOException("Unsupported storage schema version " + actualVersion
                    + "; this application supports version " + CURRENT_SCHEMA_VERSION
                    + ". Back up the data directory before applying a supported migration.");
        }
        if (!"MedPath LIS".equals(document.path("application").asText())) {
            throw new IOException("Storage manifest belongs to an unrecognized application.");
        }
    }
}
