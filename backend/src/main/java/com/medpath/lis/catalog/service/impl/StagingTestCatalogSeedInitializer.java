package com.medpath.lis.catalog.service.impl;

import com.medpath.lis.catalog.constants.CatalogConstants;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestPackageRepository;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.constants.StorageConstants;
import com.medpath.lis.common.storage.StorageManifestService;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Installs the non-clinical staging catalogue on a new data volume only.
 * Existing operator-managed catalogues are never replaced.
 */
@Component
public class StagingTestCatalogSeedInitializer implements ApplicationRunner {
    private static final Logger LOGGER = LoggerFactory.getLogger(StagingTestCatalogSeedInitializer.class);
    private static final String SEED_RESOURCE = "seed/staging/Test_Master.xlsx";
    private static final String[] TEST_HEADERS = {
            "id", "name", "category", "pricePaise", "tatHours",
            "tubeType", "sampleType", "preparation", "active"
    };

    private final boolean enabled;
    private final StorageProperties storage;
    private final StorageManifestService manifestService;
    private final ExcelTestPackageRepository packageRepository;

    public StagingTestCatalogSeedInitializer(
            @Value("${medpath.catalog.seed.enabled:false}") boolean enabled,
            StorageProperties storage,
            StorageManifestService manifestService,
            ExcelTestPackageRepository packageRepository) {
        this.enabled = enabled;
        this.storage = storage;
        this.manifestService = manifestService;
        this.packageRepository = packageRepository;
    }

    @Override
    public void run(ApplicationArguments arguments) throws Exception {
        if (!enabled) {
            LOGGER.info("Staging test catalogue seed is disabled.");
            return;
        }

        // Ensure the persistent data root and Configuration directory are ready.
        manifestService.initialize();
        Path destination = storage.resolve(
                StorageConstants.CONFIGURATION_DIRECTORY,
                CatalogConstants.WORKBOOK_FILE_NAME);
        Files.createDirectories(destination.getParent());

        if (Files.exists(destination)) {
            LOGGER.info("Existing test catalogue preserved; staging seed was not copied: {}", destination);
            return;
        }

        ClassPathResource seed = new ClassPathResource(SEED_RESOURCE);
        if (!seed.exists()) {
            throw new IllegalStateException("Staging catalogue seed resource is missing: " + SEED_RESOURCE);
        }

        Path temporary = Files.createTempFile(destination.getParent(), ".test-master-seed-", ".xlsx");
        try {
            try (InputStream input = seed.getInputStream()) {
                Files.copy(input, temporary, StandardCopyOption.REPLACE_EXISTING);
            }
            validateWorkbook(temporary);
            try (InputStream input = Files.newInputStream(temporary)) {
                packageRepository.validateUpload(input);
            }

            // No REPLACE_EXISTING: if another process/operator created the file,
            // keep that authoritative workbook and discard this temporary seed.
            try {
                Files.move(temporary, destination);
                LOGGER.warn("Installed NON-PRODUCTION staging test catalogue at {}. "
                        + "Its prices and preparation guidance are illustrative and must not be used for real billing or clinical decisions.",
                        destination);
            } catch (java.nio.file.FileAlreadyExistsException concurrentCreation) {
                LOGGER.info("Test catalogue appeared during seed initialization; existing catalogue preserved: {}", destination);
            }
        } finally {
            Files.deleteIfExists(temporary);
        }
    }

    private void validateWorkbook(Path path) throws Exception {
        try (InputStream input = Files.newInputStream(path);
             Workbook workbook = new XSSFWorkbook(input)) {
            Sheet tests = workbook.getSheet(CatalogConstants.WORKSHEET_NAME);
            if (tests == null || tests.getRow(0) == null) {
                throw new IllegalStateException("Staging Test_Master.xlsx must contain a Tests worksheet and header row.");
            }

            DataFormatter formatter = new DataFormatter();
            Row header = tests.getRow(0);
            for (int column = 0; column < TEST_HEADERS.length; column++) {
                String actual = formatter.formatCellValue(header.getCell(column)).trim();
                if (!TEST_HEADERS[column].equalsIgnoreCase(actual)) {
                    throw new IllegalStateException("Invalid staging Test Master header at column "
                            + (column + 1) + ": expected " + TEST_HEADERS[column] + ".");
                }
            }

            Set<String> identifiers = new HashSet<>();
            for (int rowIndex = 1; rowIndex <= tests.getLastRowNum(); rowIndex++) {
                Row row = tests.getRow(rowIndex);
                if (row == null) continue;
                String id = formatter.formatCellValue(row.getCell(0)).trim();
                if (id.isBlank()) continue;
                if (!identifiers.add(id.toUpperCase(Locale.ROOT))) {
                    throw new IllegalStateException("Duplicate test identifier in staging workbook: " + id);
                }
                String name = formatter.formatCellValue(row.getCell(1)).trim();
                String category = formatter.formatCellValue(row.getCell(2)).trim();
                String price = formatter.formatCellValue(row.getCell(3)).trim();
                String tat = formatter.formatCellValue(row.getCell(4)).trim();
                String active = formatter.formatCellValue(row.getCell(8)).trim();
                if (name.isBlank() || category.isBlank()
                        || !price.matches("\\d+") || !tat.matches("\\d+")
                        || !("true".equalsIgnoreCase(active) || "false".equalsIgnoreCase(active))) {
                    throw new IllegalStateException("Invalid required test values in staging workbook row " + (rowIndex + 1) + ".");
                }
            }
            if (identifiers.isEmpty()) {
                throw new IllegalStateException("Staging Test Master workbook contains no test definitions.");
            }
        }
    }
}
