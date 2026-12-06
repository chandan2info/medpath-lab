package com.medpath.lis.common.storage;

import com.medpath.lis.common.exception.LocalStorageException;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.OutputStream;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;

import static org.junit.jupiter.api.Assertions.*;

class ExcelWorkbookWriterTest {
    @TempDir
    Path temporaryDirectory;

    private void writeValidWorkbook(OutputStream output) throws Exception {
        try (Workbook workbook = new XSSFWorkbook()) {
            workbook.createSheet("Data").createRow(0).createCell(0).setCellValue("valid");
            workbook.write(output);
        }
    }

    @Test
    void writesAndReopensWorkbookBeforeReturning() throws Exception {
        Path target = temporaryDirectory.resolve("Patients.xlsx");

        ExcelWorkbookWriter.write(target, this::writeValidWorkbook);

        assertTrue(Files.isRegularFile(target));
        try (Workbook workbook = org.apache.poi.ss.usermodel.WorkbookFactory.create(target.toFile())) {
            assertEquals("valid", workbook.getSheetAt(0).getRow(0).getCell(0).getStringCellValue());
        }
    }

    @Test
    void preservesPreviousWorkbookWhenGeneratedContentIsInvalid() throws Exception {
        Path target = temporaryDirectory.resolve("Patients.xlsx");
        ExcelWorkbookWriter.write(target, this::writeValidWorkbook);
        byte[] original = Files.readAllBytes(target);

        assertThrows(LocalStorageException.class,
                () -> ExcelWorkbookWriter.write(target, output -> output.write("not-an-xlsx".getBytes())));

        assertArrayEquals(original, Files.readAllBytes(target));
    }

    @Test
    void rejectsWorkbookWhenAnotherProcessHoldsSidecarLock() throws Exception {
        Path target = temporaryDirectory.resolve("Patients.xlsx");
        Path lockPath = temporaryDirectory.resolve(".Patients.xlsx.lock");
        try (FileChannel channel = FileChannel.open(lockPath,
                StandardOpenOption.CREATE, StandardOpenOption.WRITE);
             FileLock lock = channel.lock()) {
            assertThrows(LocalStorageException.class,
                    () -> ExcelWorkbookWriter.write(target, this::writeValidWorkbook));
        }
        assertFalse(Files.exists(target));
    }

    @Test
    void replacesExistingWorkbookOnlyAfterSuccessfulValidation() throws Exception {
        Path target = temporaryDirectory.resolve("Billing.xlsx");
        ExcelWorkbookWriter.write(target, this::writeValidWorkbook);

        ExcelWorkbookWriter.write(target, output -> {
            try (Workbook workbook = new XSSFWorkbook()) {
                workbook.createSheet("Invoices").createRow(0).createCell(0).setCellValue("updated");
                workbook.createSheet("Payments");
                workbook.write(output);
            }
        });

        try (Workbook workbook = org.apache.poi.ss.usermodel.WorkbookFactory.create(target.toFile())) {
            assertEquals(2, workbook.getNumberOfSheets());
            assertEquals("updated", workbook.getSheet("Invoices").getRow(0).getCell(0).getStringCellValue());
        }
    }

    @Test
    void preservesPreviousWorkbookAndCleansTemporaryFileWhenGenerationIsInterrupted() throws Exception {
        Path target = temporaryDirectory.resolve("Patients.xlsx");
        ExcelWorkbookWriter.write(target, this::writeValidWorkbook);
        byte[] original = Files.readAllBytes(target);

        assertThrows(LocalStorageException.class, () -> ExcelWorkbookWriter.write(target, output -> {
            output.write("partial".getBytes());
            throw new java.io.IOException("simulated interrupted generation");
        }));

        assertArrayEquals(original, Files.readAllBytes(target));
        try (var files = Files.list(temporaryDirectory)) {
            assertFalse(files.anyMatch(file -> file.getFileName().toString().startsWith(".medpath-workbook-")));
        }
    }

    @Test
    void rejectsWorkbookWithoutWorksheetsAndRetainsPreviousWorkbook() throws Exception {
        Path target = temporaryDirectory.resolve("Patients.xlsx");
        ExcelWorkbookWriter.write(target, this::writeValidWorkbook);
        byte[] original = Files.readAllBytes(target);

        assertThrows(LocalStorageException.class, () -> ExcelWorkbookWriter.write(target, output -> {
            try (Workbook workbook = new XSSFWorkbook()) {
                workbook.write(output);
            }
        }));

        assertArrayEquals(original, Files.readAllBytes(target));
    }

}
