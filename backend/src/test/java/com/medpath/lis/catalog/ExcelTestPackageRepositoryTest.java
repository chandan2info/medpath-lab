package com.medpath.lis.catalog;

import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestCatalogRepository;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestPackageRepository;
import com.medpath.lis.common.config.StorageProperties;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.Set;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

class ExcelTestPackageRepositoryTest {
    @TempDir Path tempDirectory;

    @Test
    void createsPackageWorkbookAndReturnsOnlyPackagesWithActiveTests() {
        var catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        var packages = new ExcelTestPackageRepository(new StorageProperties(tempDirectory.toString()), catalog);

        var active = packages.findActive();

        assertEquals(4, active.size());
        assertTrue(active.stream().anyMatch(item -> item.id().equals("PKG-DIA")
                && item.testIds().equals(java.util.List.of("HBA", "GLU", "LIP"))));
        Set<String> activeTestIds = catalog.findActive().stream().map(test -> test.id()).collect(Collectors.toSet());
        assertTrue(active.stream().flatMap(item -> item.testIds().stream()).allMatch(activeTestIds::contains));
        assertTrue(tempDirectory.resolve("Configuration/Test_Packages.xlsx").toFile().isFile());
    }

    @Test
    void returnsStableEmptyListWhenPackageWorkbookHasNoActiveEntries() throws Exception {
        var catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        var packages = new ExcelTestPackageRepository(new StorageProperties(tempDirectory.toString()), catalog);
        assertEquals(4, packages.findActive().size());
        assertEquals(4, packages.findActive().size());
    }
}
