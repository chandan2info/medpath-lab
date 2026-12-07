package com.medpath.lis.common.config;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class StoragePropertiesTest {
    @TempDir
    Path temporaryDirectory;

    @Test
    void resolvesRelativeSegmentsUnderNormalizedDataRoot() {
        StorageProperties properties = new StorageProperties(temporaryDirectory.resolve("MedPath_Data").toString());

        Path resolved = properties.resolve("Data", "Patients.xlsx");

        assertEquals(temporaryDirectory.resolve("MedPath_Data/Data/Patients.xlsx").toAbsolutePath().normalize(), resolved);
    }

    @Test
    void rejectsParentDirectoryTraversal() {
        StorageProperties properties = new StorageProperties(temporaryDirectory.toString());

        assertThrows(IllegalArgumentException.class, () -> properties.resolve("Data", "..", "outside.xlsx"));
        assertThrows(IllegalArgumentException.class, () -> properties.resolve("../outside.xlsx"));
    }

    @Test
    void rejectsAbsolutePathSegments() {
        StorageProperties properties = new StorageProperties(temporaryDirectory.toString());

        assertThrows(IllegalArgumentException.class,
                () -> properties.resolve(temporaryDirectory.resolve("outside.xlsx").toString()));
    }

    @Test
    void rejectsBlankPathSegments() {
        StorageProperties properties = new StorageProperties(temporaryDirectory.toString());

        assertThrows(IllegalArgumentException.class, () -> properties.resolve("Data", " "));
    }

    @Test
    void createsMissingRootAndVerifiesItIsWritable() throws IOException {
        Path dataRoot = temporaryDirectory.resolve("new").resolve("MedPath_Data");
        StorageProperties properties = new StorageProperties(dataRoot.toString());

        Path prepared = properties.validateAndPrepareRoot();

        assertEquals(dataRoot.toAbsolutePath().normalize(), prepared);
        assertTrue(Files.isDirectory(prepared));
        try (var entries = Files.list(prepared)) {
            assertEquals(0, entries.count(), "The temporary write probe must be removed.");
        }
    }

    @Test
    void rejectsAFileAsTheConfiguredRoot() throws IOException {
        Path file = Files.createFile(temporaryDirectory.resolve("not-a-directory.xlsx"));
        StorageProperties properties = new StorageProperties(file.toString());

        assertThrows(IOException.class, properties::validateAndPrepareRoot);
    }
}
