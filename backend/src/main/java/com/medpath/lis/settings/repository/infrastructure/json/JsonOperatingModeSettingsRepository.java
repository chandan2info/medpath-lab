package com.medpath.lis.settings.repository.infrastructure.json;

import com.medpath.lis.common.constants.StorageConstants;
import com.medpath.lis.settings.constants.SettingsConstants;

import com.medpath.lis.common.exception.UserStorageException;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.settings.domain.model.OperatingModeSettings;
import com.medpath.lis.settings.repository.OperatingModeSettingsRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermission;
import java.util.EnumSet;

/** Atomic JSON-file adapter for local operating-mode settings. */
@Repository
public class JsonOperatingModeSettingsRepository implements OperatingModeSettingsRepository {
    private final JsonMapper mapper;
    private final Path settingsFile;
    private volatile OperatingModeSettings cached;

    @Autowired
    public JsonOperatingModeSettingsRepository(JsonMapper mapper, StorageProperties storage) {
        this.mapper = mapper;
        this.settingsFile = storage.resolve(StorageConstants.SYSTEM_DIRECTORY, SettingsConstants.OPERATING_MODE_FILE_NAME);
        this.cached = readFromDisk();
    }

    public JsonOperatingModeSettingsRepository(JsonMapper mapper, String dataRoot) {
        this(mapper, new StorageProperties(dataRoot));
    }

    @Override
    public OperatingModeSettings load() {
        return cached;
    }

    @Override
    public synchronized void save(OperatingModeSettings settings) {
        Path temporary = null;
        try {
            Files.createDirectories(settingsFile.getParent());
            restrictPermissions(settingsFile.getParent(), true);
            temporary = Files.createTempFile(settingsFile.getParent(), "settings-", ".tmp");
            mapper.writerWithDefaultPrettyPrinter().writeValue(temporary.toFile(), settings);
            restrictPermissions(temporary, false);
            try {
                Files.move(temporary, settingsFile, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException ignored) {
                Files.move(temporary, settingsFile, StandardCopyOption.REPLACE_EXISTING);
            }
            restrictPermissions(settingsFile, false);
            cached = settings;
        } catch (IOException | tools.jackson.core.JacksonException exception) {
            throw new UserStorageException("Unable to safely save local system settings.", exception);
        } finally {
            if (temporary != null) {
                try { Files.deleteIfExists(temporary); } catch (IOException ignored) { }
            }
        }
    }

    private OperatingModeSettings readFromDisk() {
        if (Files.notExists(settingsFile)) return OperatingModeSettings.defaults();
        try {
            OperatingModeSettings loaded = mapper.readValue(settingsFile.toFile(), OperatingModeSettings.class);
            if (loaded == null || loaded.schemaVersion() != 1) {
                throw new UserStorageException("Unsupported local system settings version.",
                        new IllegalStateException("Expected settings schema version 1."));
            }
            return loaded;
        } catch (tools.jackson.core.JacksonException exception) {
            throw new UserStorageException("Unable to read local system settings.", exception);
        }
    }

    private void restrictPermissions(Path path, boolean directory) {
        try {
            if (directory) {
                Files.setPosixFilePermissions(path, EnumSet.of(PosixFilePermission.OWNER_READ,
                        PosixFilePermission.OWNER_WRITE, PosixFilePermission.OWNER_EXECUTE));
            } else {
                Files.setPosixFilePermissions(path, EnumSet.of(PosixFilePermission.OWNER_READ,
                        PosixFilePermission.OWNER_WRITE));
            }
        } catch (UnsupportedOperationException | IOException ignored) {
            // Windows protection is configured through installer-managed NTFS ACLs.
        }
    }
}
