package com.medpath.lis.common.config;

import com.medpath.lis.common.constants.AppConstants;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Objects;

/**
 * Typed configuration and path boundary for the local MedPath data directory.
 *
 * <p>All repository paths must be resolved through this class so a configured
 * data root cannot be escaped by an absolute path or a parent-directory segment.</p>
 */
@ConfigurationProperties(prefix = "medpath.storage")
public class StorageProperties {
    private Path root = Path.of(AppConstants.DEFAULT_DATA_DIRECTORY);

    public StorageProperties() {}

    /** Convenience constructor retained for isolated repository tests. */
    public StorageProperties(String root) {
        setRoot(Path.of(root));
    }

    public Path getRoot() {
        return root;
    }

    public void setRoot(Path root) {
        this.root = (root == null ? Path.of(AppConstants.DEFAULT_DATA_DIRECTORY) : root)
                .toAbsolutePath()
                .normalize();
    }

    /**
     * Resolves relative path segments beneath the configured data root.
     *
     * @throws IllegalArgumentException when a segment is absolute or attempts
     *                                  to navigate outside the configured root
     */
    public Path resolve(String... segments) {
        Path base = root.toAbsolutePath().normalize();
        Path resolved = base;
        if (segments != null) {
            for (String segment : segments) {
                if (segment == null || segment.isBlank()) {
                    throw new IllegalArgumentException("Storage path segments must not be blank.");
                }
                Path part = Path.of(segment);
                if (part.isAbsolute()) {
                    throw new IllegalArgumentException("Absolute storage path segments are not allowed.");
                }
                for (Path name : part) {
                    if (Objects.equals(name.toString(), "..")) {
                        throw new IllegalArgumentException("Storage path must remain inside the configured data directory.");
                    }
                }
                resolved = resolved.resolve(part).normalize();
                if (!resolved.startsWith(base)) {
                    throw new IllegalArgumentException("Storage path must remain inside the configured data directory.");
                }
            }
        }
        return resolved;
    }

    /**
     * Creates the configured root when absent and verifies that a temporary
     * file can be created there before repositories begin writing workbooks.
     */
    public Path validateAndPrepareRoot() throws IOException {
        Path normalizedRoot = root.toAbsolutePath().normalize();
        Files.createDirectories(normalizedRoot);
        if (!Files.isDirectory(normalizedRoot)) {
            throw new IOException("Configured MedPath data root is not a directory: " + normalizedRoot);
        }
        Path probe = Files.createTempFile(normalizedRoot, ".medpath-storage-check-", ".tmp");
        try {
            if (!Files.isRegularFile(probe)) {
                throw new IOException("Unable to verify write access to MedPath data root: " + normalizedRoot);
            }
        } finally {
            Files.deleteIfExists(probe);
        }
        return normalizedRoot;
    }
}
