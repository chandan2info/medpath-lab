package com.medpath.lis.result.repository.infrastructure.excel;

import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.constants.StorageConstants;
import com.medpath.lis.common.exception.BusinessConflictException;
import com.medpath.lis.common.exception.LocalStorageException;
import com.medpath.lis.result.domain.model.CriticalNotification;
import com.medpath.lis.result.repository.CriticalNotificationRepository;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Repository;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.*;
import java.util.ArrayList;
import java.util.List;

@Repository
public class ExcelCriticalNotificationRepository implements CriticalNotificationRepository {
    private static final String FILE_NAME = "Critical_Notifications.xlsx";
    private static final String SHEET_NAME = "Notifications";
    private static final String[] HEADERS = {"id","resultSetId","specimenId","criticalValues","recipient","channel","notes","confirmedAt","confirmedBy","idempotencyKey"};
    private final Path workbookPath;

    public ExcelCriticalNotificationRepository(StorageProperties storage) {
        this.workbookPath = storage.resolve(StorageConstants.DATA_DIRECTORY, FILE_NAME);
    }

    @Override
    public synchronized CriticalNotification record(CriticalNotification notification) {
        List<CriticalNotification> items = read();
        for (CriticalNotification item : items) {
            if (item.idempotencyKey().equals(notification.idempotencyKey())) {
                if (!item.resultSetId().equals(notification.resultSetId())
                        || !item.recipient().equals(notification.recipient())
                        || !item.criticalValues().equals(notification.criticalValues())
                        || !item.channel().equals(notification.channel())
                        || !item.notes().equals(notification.notes())) {
                    throw new BusinessConflictException("Idempotency key was reused with different notification details.");
                }
                return item;
            }
        }
        items.add(notification);
        write(items);
        return notification;
    }


    @Override
    public synchronized boolean hasConfirmedNotification(String resultSetId) {
        return read().stream().anyMatch(item -> item.resultSetId().equals(resultSetId));
    }
    private List<CriticalNotification> read() {
        if (!Files.exists(workbookPath)) return new ArrayList<>();
        try (InputStream in = Files.newInputStream(workbookPath); Workbook workbook = new XSSFWorkbook(in)) {
            Sheet sheet = workbook.getSheet(SHEET_NAME);
            List<CriticalNotification> items = new ArrayList<>();
            if (sheet == null) return items;
            for (int i = 1; i <= sheet.getLastRowNum(); i++) {
                Row row = sheet.getRow(i);
                if (row == null) continue;
                items.add(new CriticalNotification(cell(row,0),cell(row,1),cell(row,2),cell(row,3),
                        cell(row,4),cell(row,5),cell(row,6),cell(row,7),cell(row,8),cell(row,9)));
            }
            return items;
        } catch (Exception ex) {
            throw new LocalStorageException("Unable to read critical notification workbook.", ex);
        }
    }

    private void write(List<CriticalNotification> items) {
        try {
            Files.createDirectories(workbookPath.getParent());
            Path temp = workbookPath.resolveSibling(workbookPath.getFileName() + ".tmp");
            try (Workbook workbook = new XSSFWorkbook()) {
                Sheet sheet = workbook.createSheet(SHEET_NAME);
                writeRow(sheet.createRow(0), HEADERS);
                int index = 1;
                for (CriticalNotification item : items) {
                    writeRow(sheet.createRow(index++), new String[] {
                            item.id(),item.resultSetId(),item.specimenId(),item.criticalValues(),item.recipient(),
                            item.channel(),item.notes(),item.confirmedAt(),item.confirmedBy(),item.idempotencyKey()
                    });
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
            throw new LocalStorageException("Unable to save critical notification workbook.", ex);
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
