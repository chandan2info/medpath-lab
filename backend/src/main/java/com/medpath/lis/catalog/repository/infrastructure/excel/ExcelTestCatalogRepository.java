package com.medpath.lis.catalog.repository.infrastructure.excel;

import com.medpath.lis.common.constants.StorageConstants;

import com.medpath.lis.catalog.constants.CatalogConstants;

import com.medpath.lis.catalog.repository.TestCatalogRepository;

import com.medpath.lis.catalog.domain.model.TestDefinition;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.annotation.Autowired;
import com.medpath.lis.common.config.StorageProperties;
import org.springframework.stereotype.Repository;

import java.io.InputStream;
import java.io.OutputStream;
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

    public synchronized List<TestDefinition> findActive() {
        if (!Files.exists(workbookPath)) writeRows(seedRows());
        List<TestDefinition> tests = readRows().stream().map(this::toDomain).filter(TestDefinition::active).toList();
        if (tests.isEmpty()) throw new TestCatalogWorkbookException("Test master workbook contains no active tests.", null);
        return tests;
    }

    public synchronized Optional<TestDefinition> findById(String id) {
        return findActive().stream().filter(test -> test.id().equalsIgnoreCase(id)).findFirst();
    }

    private List<List<String>> seedRows() {
        return List.of(
            row("CBC","CBC — Complete blood count","Haematology",20000,4,"EDTA (Purple top)","Whole blood","None"),
            row("ESR","ESR","Haematology",8000,2,"EDTA (Purple top)","Whole blood","None"),
            row("GLU","Blood glucose (fasting)","Biochemistry",12000,2,"Fluoride (Grey top)","Plasma","8–10h fasting required"),
            row("HBA","HbA1c","Biochemistry",40000,4,"EDTA (Purple top)","Whole blood","None"),
            row("LFT","Liver function test","Biochemistry",55000,6,"SST (Red/Gold top)","Serum","8h fasting recommended"),
            row("KFT","Kidney function test","Biochemistry",50000,6,"SST (Red/Gold top)","Serum","None"),
            row("LIP","Lipid profile","Biochemistry",45000,6,"SST (Red/Gold top)","Serum","10–12h fasting required"),
            row("TSH","TSH","Endocrinology",35000,6,"SST (Red/Gold top)","Serum","None"),
            row("FT3","Free T3 / T4 / TSH panel","Endocrinology",70000,8,"SST (Red/Gold top)","Serum","None"),
            row("VTD","Vitamin D (25-OH)","Endocrinology",90000,8,"SST (Red/Gold top)","Serum","None"),
            row("URI","Urine routine & microscopy","Urine",10000,2,"Universal container","Urine (midstream)","First morning sample preferred"),
            row("UCR","Urine creatinine","Urine",15000,2,"Universal container","Urine","None"),
            row("CRP","C-Reactive Protein","Biochemistry",32000,4,"SST (Red/Gold top)","Serum","None"),
            row("FER","Serum Ferritin","Biochemistry",38000,6,"SST (Red/Gold top)","Serum","None"),
            row("B12","Vitamin B12","Biochemistry",75000,6,"SST (Red/Gold top)","Serum","None")
        );
    }

    private List<String> row(String id,String name,String category,long price,int tat,String tube,String sample,String prep) {
        return List.of(id,name,category,Long.toString(price),Integer.toString(tat),tube,sample,prep,"true");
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

    private void writeRows(List<List<String>> rows) {
        try {
            Files.createDirectories(workbookPath.getParent());
            Path temp=Files.createTempFile(workbookPath.getParent(),"test-master-",".xlsx.tmp");
            try {
                try(Workbook workbook=new XSSFWorkbook();OutputStream out=Files.newOutputStream(temp)) {
                    Sheet sheet=workbook.createSheet(CatalogConstants.WORKSHEET_NAME); Row header=sheet.createRow(0);
                    for(int c=0;c<HEADERS.length;c++) header.createCell(c).setCellValue(HEADERS[c]);
                    int i=1;
                    for(List<String> values:rows){Row row=sheet.createRow(i++);for(int c=0;c<HEADERS.length;c++)row.createCell(c).setCellValue(values.get(c));}
                    workbook.write(out);
                }
                try{Files.move(temp,workbookPath,StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE);}
                catch(AtomicMoveNotSupportedException ex){Files.move(temp,workbookPath,StandardCopyOption.REPLACE_EXISTING);}
            } finally { Files.deleteIfExists(temp); }
        } catch(Exception ex){throw new TestCatalogWorkbookException("Unable to create test master workbook.",ex);}
    }

    private TestDefinition toDomain(List<String> row) {
        return new TestDefinition(row.get(0),row.get(1),row.get(2),Long.parseLong(row.get(3)),
                Integer.parseInt(row.get(4)),row.get(5),row.get(6),row.get(7),Boolean.parseBoolean(row.get(8)));
    }
    private String cellText(Cell cell){return cell==null?"":new DataFormatter().formatCellValue(cell).trim();}

    public static class TestCatalogWorkbookException extends com.medpath.lis.common.exception.LocalStorageException {
        public TestCatalogWorkbookException(String message,Throwable cause){super(message,cause);}
    }
}
