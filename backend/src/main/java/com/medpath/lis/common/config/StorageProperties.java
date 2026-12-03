package com.medpath.lis.common.config;

import com.medpath.lis.common.constants.AppConstants;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.nio.file.Path;

/** Typed configuration for the local MedPath data directory. */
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
        this.root = root == null ? Path.of(AppConstants.DEFAULT_DATA_DIRECTORY) : root;
    }

    public Path resolve(String... segments) {
        Path resolved = root;
        for (String segment : segments) {
            resolved = resolved.resolve(segment);
        }
        return resolved.toAbsolutePath().normalize();
    }
}
