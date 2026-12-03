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
        return readRows().stream().map(this::toDomain).filter(TestDefinition::active).toList();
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

    private String cellText(Cell cell){return cell==null?"":new DataFormatter().formatCellValue(cell).trim();}

    public static class TestCatalogWorkbookException extends ServiceUnavailableException {
        public TestCatalogWorkbookException(String message,Throwable cause){super(message,cause);}
    }
}
