package com.medpath.lis.settings.repository.infrastructure.json;

import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.constants.StorageConstants;
import com.medpath.lis.common.exception.UserStorageException;
import com.medpath.lis.settings.domain.model.CollectionPaymentPolicy;
import com.medpath.lis.settings.constants.SettingsConstants;
import com.medpath.lis.settings.repository.CollectionPaymentPolicyRepository;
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

/** Atomic JSON-file persistence adapter for collection payment policy. */
@Repository
public class JsonCollectionPaymentPolicyRepository implements CollectionPaymentPolicyRepository {
    private final JsonMapper mapper;
    private final Path settingsFile;
    private volatile CollectionPaymentPolicy cached;

    @Autowired
    public JsonCollectionPaymentPolicyRepository(JsonMapper mapper, StorageProperties storage) {
        this.mapper = mapper;
        this.settingsFile = storage.resolve(StorageConstants.SYSTEM_DIRECTORY, SettingsConstants.COLLECTION_PAYMENT_POLICY_FILE_NAME);
        this.cached = readFromDisk();
    }

    @Override
    public CollectionPaymentPolicy load() { return cached; }

    @Override
    public synchronized void save(CollectionPaymentPolicy policy) {
        Path temporary = null;
        try {
            Files.createDirectories(settingsFile.getParent());
            restrictPermissions(settingsFile.getParent(), true);
            temporary = Files.createTempFile(settingsFile.getParent(), "collection-policy-", ".tmp");
            mapper.writerWithDefaultPrettyPrinter().writeValue(temporary.toFile(), policy);
            restrictPermissions(temporary, false);
            try {
                Files.move(temporary, settingsFile, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException ignored) {
                Files.move(temporary, settingsFile, StandardCopyOption.REPLACE_EXISTING);
            }
            restrictPermissions(settingsFile, false);
            cached = policy;
        } catch (IOException | tools.jackson.core.JacksonException exception) {
            throw new UserStorageException("Unable to safely save collection payment policy.", exception);
        } finally {
            if (temporary != null) {
                try { Files.deleteIfExists(temporary); } catch (IOException ignored) { }
            }
        }
    }

    private CollectionPaymentPolicy readFromDisk() {
        if (Files.notExists(settingsFile)) return CollectionPaymentPolicy.defaults();
        try {
            CollectionPaymentPolicy loaded = mapper.readValue(settingsFile.toFile(), CollectionPaymentPolicy.class);
            if (loaded == null || loaded.schemaVersion() != 1 || loaded.method() == null) {
                throw new UserStorageException("Unsupported local collection payment policy version.",
                        new IllegalStateException("Expected policy schema version 1."));
            }
            return loaded;
        } catch (tools.jackson.core.JacksonException exception) {
            throw new UserStorageException("Unable to read local collection payment policy.", exception);
        }
    }

    private void restrictPermissions(Path path, boolean directory) {
        try {
            if (directory) Files.setPosixFilePermissions(path, EnumSet.of(PosixFilePermission.OWNER_READ,
                    PosixFilePermission.OWNER_WRITE, PosixFilePermission.OWNER_EXECUTE));
            else Files.setPosixFilePermissions(path, EnumSet.of(PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE));
        } catch (UnsupportedOperationException | IOException ignored) {
            // Windows protection is configured through installer-managed NTFS ACLs.
        }
    }
}
