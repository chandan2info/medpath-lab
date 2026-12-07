package com.medpath.lis.common.storage;

import com.medpath.lis.common.exception.LocalStorageException;
import org.apache.poi.ss.usermodel.WorkbookFactory;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.channels.OverlappingFileLockException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Shared safe-write pipeline for local Excel workbooks.
 *
 * <p>Serializes writes within this process and coordinates cooperating
 * processes through a sidecar lock file. Data is written to a temporary file,
 * reopened with Apache POI for validation, then moved over the target.</p>
 *
 * <p>This reduces partial-write risk but does not provide database-grade
 * transactions or guarantee recovery from every power-loss/filesystem failure.</p>
 */
public final class ExcelWorkbookWriter {
    private static final ConcurrentMap<Path, ReentrantLock> JVM_LOCKS = new ConcurrentHashMap<>();

    private ExcelWorkbookWriter() {}

    @FunctionalInterface
    public interface WorkbookContent {
        void write(OutputStream output) throws Exception;
    }

    public static void write(Path target, WorkbookContent content) {
        Path normalizedTarget = target.toAbsolutePath().normalize();
        Path parent = normalizedTarget.getParent();
        if (parent == null) {
            throw new LocalStorageException("Workbook path has no parent directory: " + normalizedTarget, null);
        }

        ReentrantLock processLock = JVM_LOCKS.computeIfAbsent(normalizedTarget, ignored -> new ReentrantLock());
        processLock.lock();
        Path temporary = null;
        Path lockPath = parent.resolve("." + normalizedTarget.getFileName() + ".lock");

        try {
            Files.createDirectories(parent);
            try (FileChannel lockChannel = FileChannel.open(lockPath,
                    StandardOpenOption.CREATE, StandardOpenOption.WRITE);
                 FileLock ignored = acquireLock(lockChannel, normalizedTarget)) {
                temporary = Files.createTempFile(parent, ".medpath-workbook-", ".xlsx.tmp");
                try (OutputStream output = Files.newOutputStream(temporary,
                        StandardOpenOption.WRITE, StandardOpenOption.TRUNCATE_EXISTING)) {
                    content.write(output);
                    output.flush();
                }

                validateWorkbook(temporary);
                replaceTarget(temporary, normalizedTarget);
                temporary = null;
                StorageWriteHealth.recordSuccess();
            }
        } catch (LocalStorageException exception) {
            StorageWriteHealth.recordFailure();
            throw exception;
        } catch (Exception exception) {
            StorageWriteHealth.recordFailure();
            throw new LocalStorageException("Unable to safely save workbook: " + normalizedTarget
                    + ". The previous workbook has been retained when replacement had not completed.", exception);
        } finally {
            if (temporary != null) {
                try {
                    Files.deleteIfExists(temporary);
                } catch (IOException ignored) {
                    // Orphaned temp files are non-authoritative and can be cleaned by recovery tooling.
                }
            }
            processLock.unlock();
        }
    }

    private static FileLock acquireLock(FileChannel channel, Path target) throws IOException {
        try {
            FileLock lock = channel.tryLock();
            if (lock == null) {
                throw new LocalStorageException("Workbook is currently being written by another process: " + target, null);
            }
            return lock;
        } catch (OverlappingFileLockException exception) {
            throw new LocalStorageException("Workbook is currently being written by another operation: " + target, exception);
        }
    }

    private static void validateWorkbook(Path temporary) throws IOException {
        try (var workbook = WorkbookFactory.create(temporary.toFile())) {
            if (workbook.getNumberOfSheets() == 0) {
                throw new IOException("Generated workbook contains no worksheets.");
            }
        }
    }

    private static void replaceTarget(Path temporary, Path target) throws IOException {
        try {
            Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException exception) {
            Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }
}
