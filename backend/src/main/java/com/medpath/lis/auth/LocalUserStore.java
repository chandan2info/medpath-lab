package com.medpath.lis.auth;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermission;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

@Component
public class LocalUserStore {
    private final JsonMapper mapper;
    private final PasswordEncoder passwordEncoder;
    private final Path usersFile;
    private List<MedPathUser> users;

    public LocalUserStore(
            JsonMapper mapper,
            PasswordEncoder passwordEncoder,
            @Value("${medpath.storage.root:./MedPath_Data}") String dataRoot
    ) {
        this.mapper = mapper;
        this.passwordEncoder = passwordEncoder;
        this.usersFile = Path.of(dataRoot).resolve("System/security/users.json").toAbsolutePath().normalize();
        load();
    }

    public synchronized boolean isInitialSetupRequired() {
        return users.isEmpty();
    }

    public synchronized MedPathUser createInitialAdministrator(
            String username, String displayName, String rawPassword
    ) {
        if (!users.isEmpty()) {
            throw new IllegalStateException("Initial administrator has already been configured.");
        }
        MedPathUser admin = new MedPathUser(
                UUID.randomUUID(),
                normalize(username),
                displayName.trim(),
                "ADMINISTRATOR",
                passwordEncoder.encode(rawPassword),
                true
        );
        List<MedPathUser> initialUsers = List.of(admin);
        persist(initialUsers);
        users = initialUsers;
        return admin;
    }

    public synchronized Optional<MedPathUser> authenticate(String username, String rawPassword) {
        return users.stream()
                .filter(MedPathUser::enabled)
                .filter(user -> user.username().equals(normalize(username)))
                .filter(user -> passwordEncoder.matches(rawPassword, user.passwordHash()))
                .findFirst();
    }

    private void load() {
        try {
            if (Files.notExists(usersFile)) {
                users = List.of();
                return;
            }
            users = mapper.readValue(usersFile.toFile(), new TypeReference<>() {});
        } catch (tools.jackson.core.JacksonException exception) {
            throw new IllegalStateException("Unable to read the local user security store.", exception);
        }
    }

    private void persist(List<MedPathUser> usersToPersist) {
        try {
            Files.createDirectories(usersFile.getParent());
            restrictDirectoryPermissions(usersFile.getParent());
            Path temporary = Files.createTempFile(usersFile.getParent(), "users-", ".tmp");
            try {
                mapper.writerWithDefaultPrettyPrinter().writeValue(temporary.toFile(), usersToPersist);
                restrictFilePermissions(temporary);
                try {
                    Files.move(temporary, usersFile, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
                } catch (AtomicMoveNotSupportedException ignored) {
                    Files.move(temporary, usersFile, StandardCopyOption.REPLACE_EXISTING);
                }
                restrictFilePermissions(usersFile);
            } finally {
                Files.deleteIfExists(temporary);
            }
        } catch (IOException exception) {
            throw new IllegalStateException("Unable to safely save the local user security store.", exception);
        }
    }

    private void restrictFilePermissions(Path path) {
        try {
            Files.setPosixFilePermissions(path, EnumSet.of(
                    PosixFilePermission.OWNER_READ,
                    PosixFilePermission.OWNER_WRITE
            ));
        } catch (UnsupportedOperationException | IOException ignored) {
            // Windows uses inherited ACLs; installer-level folder ACLs must protect this file.
        }
    }

    private void restrictDirectoryPermissions(Path path) {
        try {
            Files.setPosixFilePermissions(path, EnumSet.of(
                    PosixFilePermission.OWNER_READ,
                    PosixFilePermission.OWNER_WRITE,
                    PosixFilePermission.OWNER_EXECUTE
            ));
        } catch (UnsupportedOperationException | IOException ignored) {
            // Windows uses inherited ACLs; installer-level folder ACLs must protect this directory.
        }
    }

    private String normalize(String username) {
        return username.trim().toLowerCase(Locale.ROOT);
    }
}
