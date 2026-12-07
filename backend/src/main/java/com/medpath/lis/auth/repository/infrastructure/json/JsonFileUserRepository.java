package com.medpath.lis.auth.repository.infrastructure.json;

import com.medpath.lis.auth.constants.AuthConstants;
import com.medpath.lis.common.constants.StorageConstants;

import com.medpath.lis.auth.domain.model.MedPathUser;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.exception.UserStorageException;
import com.medpath.lis.auth.repository.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermission;
import java.util.EnumSet;
import java.util.List;

/** JSON persistence adapter for Phase 1 local storage. */
@Repository
public class JsonFileUserRepository implements UserRepository {
    private final JsonMapper mapper;
    private final Path usersFile;
    private volatile List<MedPathUser> users;

    @Autowired
    public JsonFileUserRepository(JsonMapper mapper, StorageProperties storage) {
        this.mapper = mapper;
        this.usersFile = storage.resolve(StorageConstants.SYSTEM_DIRECTORY, StorageConstants.SECURITY_DIRECTORY, AuthConstants.USER_STORE_FILE_NAME);
        this.users = readFromDisk();
    }

    public JsonFileUserRepository(JsonMapper mapper, String dataRoot) {
        this(mapper, new StorageProperties(dataRoot));
    }

    @Override
    public List<MedPathUser> findAll() {
        return List.copyOf(users);
    }

    @Override
    public synchronized void saveAll(List<MedPathUser> usersToSave) {
        List<MedPathUser> snapshot = List.copyOf(usersToSave);
        writeToDisk(snapshot);
        this.users = snapshot;
    }

    private List<MedPathUser> readFromDisk() {
        if (Files.notExists(usersFile)) return List.of();
        try {
            List<MedPathUser> stored = mapper.readValue(usersFile.toFile(), new TypeReference<>() {});
            List<MedPathUser> migrated = new java.util.ArrayList<>(stored.size());
            boolean changed = false;
            for (MedPathUser user : stored) {
                if (user.staffCode() == null || user.staffCode().isBlank()) {
                    migrated.add(new MedPathUser(user.id(), com.medpath.lis.common.util.StaffCodeGenerator.next(migrated),
                            user.username(), user.displayName(), user.role(), user.passwordHash(), user.enabled()));
                    changed = true;
                } else {
                    migrated.add(user);
                }
            }
            if (changed) writeToDisk(List.copyOf(migrated));
            return List.copyOf(migrated);
        } catch (tools.jackson.core.JacksonException exception) {
            throw new UserStorageException("Unable to read the local user security store.", exception);
        }
    }

    private void writeToDisk(List<MedPathUser> snapshot) {
        Path temporary = null;
        try {
            Files.createDirectories(usersFile.getParent());
            restrictPermissions(usersFile.getParent(), true);
            temporary = Files.createTempFile(usersFile.getParent(), "users-", ".tmp");
            mapper.writerWithDefaultPrettyPrinter().writeValue(temporary.toFile(), snapshot);
            restrictPermissions(temporary, false);
            try {
                Files.move(temporary, usersFile, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (AtomicMoveNotSupportedException ignored) {
                Files.move(temporary, usersFile, StandardCopyOption.REPLACE_EXISTING);
            }
            restrictPermissions(usersFile, false);
        } catch (IOException | tools.jackson.core.JacksonException exception) {
            throw new UserStorageException("Unable to safely save the local user security store.", exception);
        } finally {
            if (temporary != null) {
                try {
                    Files.deleteIfExists(temporary);
                } catch (IOException ignored) {
                    // Preserve the original persistence result; cleanup is best-effort.
                }
            }
        }
    }

    private void restrictPermissions(Path path, boolean directory) {
        try {
            if (directory) {
                Files.setPosixFilePermissions(path, EnumSet.of(PosixFilePermission.OWNER_READ,
                        PosixFilePermission.OWNER_WRITE, PosixFilePermission.OWNER_EXECUTE));
            } else {
                Files.setPosixFilePermissions(path, EnumSet.of(
                        PosixFilePermission.OWNER_READ, PosixFilePermission.OWNER_WRITE));
            }
        } catch (UnsupportedOperationException | IOException ignored) {
            // Windows protection is configured through installer-managed NTFS ACLs.
        }
    }
}
