package com.medpath.lis.catalog.repository.infrastructure.excel;

import com.medpath.lis.common.constants.StorageConstants;
import com.medpath.lis.common.exception.ServiceUnavailableException;
import com.medpath.lis.catalog.constants.CatalogConstants;
import com.medpath.lis.catalog.repository.TestCatalogRepository;
import com.medpath.lis.catalog.domain.model.TestDefinition;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.annotation.Autowired;
import com.medpath.lis.common.config.StorageProperties;
import org.springframework.stereotype.Repository;

import java.io.InputStream;
import java.nio.file.*;
import java.util.*;

@Repository
public class ExcelTestCatalogRepository implements TestCatalogRepository {
    private static final String[] HEADERS = {"id","name","category","pricePaise","tatHours","tubeType","sampleType","preparation","active"};
    private final Path workbookPath;

    @Autowired
    public ExcelTestCatalogRepository(StorageProperties storage) {
        this.workbookPath = storage.resolve(StorageConstants.CONFIGURATION_DIRECTORY, CatalogConstants.WORKBOOK_FILE_NAME);
    }

    public ExcelTestCatalogRepository(String root) {
        this(new StorageProperties(root));
    }

    @Override
    public synchronized List<TestDefinition> findActive() {
        if (!Files.exists(workbookPath)) {
            throw new TestCatalogWorkbookException(
                    "Test master workbook is missing. Create Configuration/Test_Master.xlsx and add the test master sheet before taking orders.", null);
        }
        // An empty or fully inactive master is a valid configured state.
        // Return an empty catalogue so the API can respond 200 and the UI can
        // explain that the laboratory must configure active tests.
        return readRows().stream().map(row -> {
            try {
                return new TestDefinition(row.get(0), row.get(1), row.get(2), Long.parseLong(row.get(3)),
                        Integer.parseInt(row.get(4)), row.get(5), row.get(6), row.get(7),
                        Boolean.parseBoolean(row.get(8)));
            } catch (RuntimeException error) {
                throw new TestCatalogWorkbookException(
                        "Test master workbook contains an invalid row for test: " + row.get(0), error);
            }
        }).filter(TestDefinition::active).toList();
    }

    @Override
    public synchronized Optional<TestDefinition> findById(String id) {
        return findActive().stream().filter(test -> test.id().equalsIgnoreCase(id)).findFirst();
    }

    private List<List<String>> readRows() {
        try (InputStream in = Files.newInputStream(workbookPath); Workbook workbook = new XSSFWorkbook(in)) {
            Sheet sheet = workbook.getSheet(CatalogConstants.WORKSHEET_NAME);
            if (sheet == null) return List.of();
            List<List<String>> rows = new ArrayList<>();
            for (int i=1;i<=sheet.getLastRowNum();i++) {
                Row row=sheet.getRow(i); if(row==null) continue;
                List<String> values=new ArrayList<>();
                for(int c=0;c<HEADERS.length;c++) values.add(cellText(row.getCell(c)));
                if(!values.get(0).isBlank()) rows.add(values);
            }
            return rows;
        } catch(Exception ex) { throw new TestCatalogWorkbookException("Unable to read test master workbook.",ex); }
    }

    private TestDefinition toDomain(List<String> row) {
        try {
            return new TestDefinition(row.get(0),row.get(1),row.get(2),Long.parseLong(row.get(3)),
                    Integer.parseInt(row.get(4)),row.get(5),row.get(6),row.get(7),Boolean.parseBoolean(row.get(8)));
        } catch (RuntimeException ex) {
            throw new TestCatalogWorkbookException("Test master workbook contains an invalid row for test: " + row.get(0), ex);
        }
    }


    /**
     * Validates and imports a complete Test Master workbook. The uploaded file is
     * written to a temporary sibling and atomically promoted only after every row
     * is validated, so a bad upload never replaces the active catalogue.
     */
    public synchronized int replaceFromUpload(InputStream upload) {
        Objects.requireNonNull(upload, "upload");
        Path parent = workbookPath.getParent();
        Path temporary = null;
        try {
            Files.createDirectories(parent);
            List<TestDefinition> tests;
            try (Workbook workbook = new XSSFWorkbook(upload)) {
                Sheet sheet = workbook.getSheet(CatalogConstants.WORKSHEET_NAME);
                if (sheet == null) {
                    throw new IllegalArgumentException("Workbook must contain a '"
                            + CatalogConstants.WORKSHEET_NAME + "' worksheet.");
                }
                Row header = sheet.getRow(0);
                if (header == null) throw new IllegalArgumentException("Test master header row is missing.");
                DataFormatter formatter = new DataFormatter();
                for (int index = 0; index < HEADERS.length; index++) {
                    String actual = formatter.formatCellValue(header.getCell(index)).trim();
                    if (!HEADERS[index].equalsIgnoreCase(actual)) {
                        throw new IllegalArgumentException("Column " + (index + 1)
                                + " must be '" + HEADERS[index] + "'.");
                    }
                }

                List<TestDefinition> validated = new ArrayList<>();
                Set<String> ids = new HashSet<>();
                for (int rowIndex = 1; rowIndex <= sheet.getLastRowNum(); rowIndex++) {
                    Row row = sheet.getRow(rowIndex);
                    if (row == null) continue;
                    List<String> values = new ArrayList<>(HEADERS.length);
                    for (int col = 0; col < HEADERS.length; col++) {
                        values.add(formatter.formatCellValue(row.getCell(col)).trim());
                    }
                    if (values.stream().allMatch(String::isBlank)) continue;
                    TestDefinition test;
                    try {
                        if (values.get(0).isBlank() || values.get(1).isBlank() || values.get(2).isBlank()) {
                            throw new IllegalArgumentException("test ID, name and category are required.");
                        }
                        long pricePaise = Long.parseLong(values.get(3));
                        int tatHours = Integer.parseInt(values.get(4));
                        if (pricePaise < 0 || tatHours < 0) {
                            throw new IllegalArgumentException("price and TAT cannot be negative.");
                        }
                        if (!(values.get(8).equalsIgnoreCase("true") || values.get(8).equalsIgnoreCase("false"))) {
                            throw new IllegalArgumentException("active must be true or false.");
                        }
                        test = new TestDefinition(values.get(0), values.get(1), values.get(2), pricePaise,
                                tatHours, values.get(5), values.get(6), values.get(7),
                                Boolean.parseBoolean(values.get(8)));
                    } catch (RuntimeException error) {
                        throw new IllegalArgumentException("Invalid values in row " + (rowIndex + 1)
                                + " (test ID '" + values.get(0) + "'). " + error.getMessage(), error);
                    }
                    if (!ids.add(test.id().trim().toUpperCase(Locale.ROOT))) {
                        throw new IllegalArgumentException("Duplicate test ID '" + test.id() + "'.");
                    }
                    validated.add(test);
                }
                tests = List.copyOf(validated);
                temporary = Files.createTempFile(parent, "Test_Master-", ".xlsx");
                try (var output = Files.newOutputStream(temporary, StandardOpenOption.TRUNCATE_EXISTING)) {
                    workbook.write(output);
                }
            }
            try {
                Files.move(temporary, workbookPath, StandardCopyOption.REPLACE_EXISTING,
                        StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException ignored) {
                Files.move(temporary, workbookPath, StandardCopyOption.REPLACE_EXISTING);
            }
            return tests.size();
        } catch (IllegalArgumentException error) {
            throw error;
        } catch (Exception error) {
            throw new TestCatalogWorkbookException("Unable to import test master workbook.", error);
        } finally {
            if (temporary != null) {
                try { Files.deleteIfExists(temporary); } catch (Exception ignored) { /* Best-effort cleanup. */ }
            }
        }
    }

    public synchronized boolean isConfigured() {
        return Files.isRegularFile(workbookPath);
    }

    public synchronized int countConfiguredTests() {
        return findActive().size();
    }

    public Path templatePath() {
        return workbookPath;
    }

    private String cellText(Cell cell){return cell==null?"":new DataFormatter().formatCellValue(cell).trim();}

    public static class TestCatalogWorkbookException extends ServiceUnavailableException {
        public TestCatalogWorkbookException(String message,Throwable cause){super(message,cause);}
    }
}
