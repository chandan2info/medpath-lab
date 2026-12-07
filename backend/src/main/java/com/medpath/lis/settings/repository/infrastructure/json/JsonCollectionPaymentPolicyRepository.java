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
import java.nio.file.LinkOption;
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
            rejectSymbolicLink(settingsFile.getParent());
            Files.createDirectories(settingsFile.getParent());
            rejectSymbolicLink(settingsFile.getParent());
            rejectSymbolicLink(settingsFile);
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
        rejectSymbolicLink(settingsFile.getParent());
        rejectSymbolicLink(settingsFile);
        if (Files.notExists(settingsFile, LinkOption.NOFOLLOW_LINKS)) return CollectionPaymentPolicy.defaults();
        if (!Files.isRegularFile(settingsFile, LinkOption.NOFOLLOW_LINKS)) {
            throw new UserStorageException("Local collection payment policy is not a regular file.",
                    new IOException("Expected a regular policy file."));
        }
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

    /**
     * Rejects symbolic links at the policy path boundary. Following a link here
     * could read or overwrite files outside the configured MedPath data directory.
     */
    private void rejectSymbolicLink(Path path) {
        if (path != null && Files.isSymbolicLink(path)) {
            throw new UserStorageException("Symbolic links are not allowed for local collection payment policy storage.",
                    new IOException("Symbolic link detected: " + path));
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
