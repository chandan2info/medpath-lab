package com.medpath.lis.catalog;

import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestCatalogRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import java.nio.file.Path;
import static org.junit.jupiter.api.Assertions.*;

class ExcelTestCatalogRepositoryTest {
    @TempDir Path tempDirectory;

    @Test
    void createsVersionedExcelTestMasterWithExpectedActiveTests() {
        ExcelTestCatalogRepository catalog = new ExcelTestCatalogRepository(tempDirectory.toString());
        var tests = catalog.findActive();
        assertEquals(15, tests.size());
        assertEquals(20000, catalog.findById("CBC").orElseThrow().pricePaise());
        assertTrue(tempDirectory.resolve("Configuration/Test_Master.xlsx").toFile().isFile());
    }
}
