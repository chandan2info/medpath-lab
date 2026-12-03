package com.medpath.lis.dashboard.repository.infrastructure.excel;

import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.constants.StorageConstants;
import com.medpath.lis.common.exception.BusinessConflictException;
import com.medpath.lis.common.exception.LocalStorageException;
import com.medpath.lis.dashboard.domain.model.DashboardAlert;
import com.medpath.lis.dashboard.repository.DashboardAlertRepository;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Repository;

import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.*;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@Repository
public class ExcelDashboardAlertRepository implements DashboardAlertRepository {
    private static final String FILE_NAME = "Dashboard_Alerts.xlsx";
    private static final String SHEET_NAME = "Alerts";
    private static final String[] HEADERS = {"id","type","severity","title","createdAt","resourceId",
            "status","acknowledgedAt","acknowledgedBy","note","idempotencyKey"};
    private final Path workbookPath;

    public ExcelDashboardAlertRepository(StorageProperties storage) {
        this.workbookPath = storage.resolve(StorageConstants.DATA_DIRECTORY, FILE_NAME);
    }

    @Override
    public synchronized List<DashboardAlert> findAll() {
        if (!Files.exists(workbookPath)) return new ArrayList<>();
        try (InputStream in = Files.newInputStream(workbookPath); Workbook workbook = new XSSFWorkbook(in)) {
            Sheet sheet = workbook.getSheet(SHEET_NAME);
            List<DashboardAlert> items = new ArrayList<>();
            if (sheet == null) return items;
            for (int i = 1; i <= sheet.getLastRowNum(); i++) {
                Row row = sheet.getRow(i);
                if (row != null) items.add(fromRow(row));
            }
            return items;
        } catch (Exception ex) {
            throw new LocalStorageException("Unable to read dashboard alerts workbook.", ex);
        }
    }

    @Override
    public synchronized DashboardAlert save(DashboardAlert alert) {
        List<DashboardAlert> items = findAll();
        for (int i = 0; i < items.size(); i++) {
            if (items.get(i).id().equals(alert.id())) {
                DashboardAlert current = items.get(i);
                if ("acknowledged".equals(current.status())) return current;
                items.set(i, alert);
                write(items);
                return alert;
            }
        }
        items.add(alert);
        write(items);
        return alert;
    }

    @Override
    public synchronized Optional<DashboardAlert> findById(String id) {
        return findAll().stream().filter(item -> item.id().equals(id)).findFirst();
    }

    @Override
    public synchronized DashboardAlert acknowledge(String id, String at, String actor, String note, String key) {
        List<DashboardAlert> items = findAll();
        for (int i = 0; i < items.size(); i++) {
            DashboardAlert current = items.get(i);
            if (current.idempotencyKey() != null && current.idempotencyKey().equals(key)) {
                if (!current.id().equals(id) || !current.note().equals(note == null ? "" : note)) {
                    throw new BusinessConflictException("Idempotency key was reused with different alert acknowledgement details.");
                }
                return current;
            }
            if (current.id().equals(id)) {
                if ("acknowledged".equals(current.status())) return current;
                DashboardAlert updated = current.acknowledge(at, actor, note, key);
                items.set(i, updated);
                write(items);
                return updated;
            }
        }
        throw new BusinessConflictException("Alert was not found or is no longer available.");
    }

    private DashboardAlert fromRow(Row row) {
        return new DashboardAlert(cell(row,0),cell(row,1),cell(row,2),cell(row,3),cell(row,4),
                cell(row,5),cell(row,6),cell(row,7),cell(row,8),cell(row,9),cell(row,10));
    }

    private void write(List<DashboardAlert> items) {
        try {
            Files.createDirectories(workbookPath.getParent());
            Path temp = workbookPath.resolveSibling(workbookPath.getFileName() + ".tmp");
            try (Workbook workbook = new XSSFWorkbook()) {
                Sheet sheet = workbook.createSheet(SHEET_NAME);
                writeRow(sheet.createRow(0), HEADERS);
                int index = 1;
                for (DashboardAlert item : items) {
                    writeRow(sheet.createRow(index++), new String[]{item.id(),item.type(),item.severity(),item.title(),
                            item.createdAt(),item.resourceId(),item.status(),item.acknowledgedAt(),item.acknowledgedBy(),
                            item.note(),item.idempotencyKey()});
                }
                try (OutputStream out = Files.newOutputStream(temp, StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING)) {
                    workbook.write(out);
                }
            }
            try {
                Files.move(temp, workbookPath, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException ex) {
                Files.move(temp, workbookPath, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (Exception ex) {
            throw new LocalStorageException("Unable to save dashboard alerts workbook.", ex);
        }
    }

    private void writeRow(Row row, String[] values) {
        for (int i = 0; i < values.length; i++) row.createCell(i, CellType.STRING).setCellValue(values[i] == null ? "" : values[i]);
    }

    private String cell(Row row, int index) {
        Cell value = row.getCell(index);
        return value == null ? "" : value.toString();
    }
}
