package com.medpath.lis.common.storage;

import com.medpath.lis.common.exception.LocalStorageException;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.channels.OverlappingFileLockException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Stages, validates and replaces generated PDF report artifacts.
 * This pipeline is deliberately separate from Excel workbook persistence.
 */
public final class PdfArtifactWriter {
    private static final ConcurrentMap<Path, ReentrantLock> JVM_LOCKS = new ConcurrentHashMap<>();
    private static final byte[] PDF_HEADER = "%PDF-".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] PDF_END = "%%EOF".getBytes(StandardCharsets.US_ASCII);

    private PdfArtifactWriter() {}

    public static void write(Path target, byte[] content) {
        if (content == null || content.length == 0) {
            StorageWriteHealth.recordFailure();
            throw new LocalStorageException("Generated PDF content is empty.", null);
        }
        Path normalizedTarget = target.toAbsolutePath().normalize();
        Path parent = normalizedTarget.getParent();
        if (parent == null) {
            StorageWriteHealth.recordFailure();
            throw new LocalStorageException("PDF artifact path has no parent directory.", null);
        }

        ReentrantLock processLock = JVM_LOCKS.computeIfAbsent(normalizedTarget, ignored -> new ReentrantLock());
        processLock.lock();
        Path temporary = null;
        Path lockPath = parent.resolve("." + normalizedTarget.getFileName() + ".lock");
        try {
            Files.createDirectories(parent);
            try (FileChannel channel = FileChannel.open(lockPath, StandardOpenOption.CREATE, StandardOpenOption.WRITE);
                 FileLock ignored = acquireLock(channel)) {
                temporary = Files.createTempFile(parent, ".medpath-pdf-", ".tmp");
                try (FileChannel output = FileChannel.open(temporary, StandardOpenOption.WRITE,
                        StandardOpenOption.TRUNCATE_EXISTING)) {
                    ByteBuffer buffer = ByteBuffer.wrap(content);
                    while (buffer.hasRemaining()) output.write(buffer);
                    output.force(true);
                }
                validatePdf(temporary);
                try {
                    Files.move(temporary, normalizedTarget, StandardCopyOption.REPLACE_EXISTING,
                            StandardCopyOption.ATOMIC_MOVE);
                } catch (AtomicMoveNotSupportedException exception) {
                    Files.move(temporary, normalizedTarget, StandardCopyOption.REPLACE_EXISTING);
                }
                temporary = null;
                StorageWriteHealth.recordSuccess();
            }
        } catch (LocalStorageException exception) {
            StorageWriteHealth.recordFailure();
            throw exception;
        } catch (Exception exception) {
            StorageWriteHealth.recordFailure();
            throw new LocalStorageException("Unable to safely archive generated PDF. The previous report is retained when replacement has not completed.", exception);
        } finally {
            if (temporary != null) {
                try { Files.deleteIfExists(temporary); } catch (IOException ignored) { }
            }
            processLock.unlock();
        }
    }

    private static FileLock acquireLock(FileChannel channel) throws IOException {
        try {
            FileLock lock = channel.tryLock();
            if (lock == null) throw new LocalStorageException("PDF artifact is currently being written.", null);
            return lock;
        } catch (OverlappingFileLockException exception) {
            throw new LocalStorageException("PDF artifact is currently being written.", exception);
        }
    }

    private static void validatePdf(Path path) throws IOException {
        long size = Files.size(path);
        if (size < PDF_HEADER.length + PDF_END.length) {
            throw new IOException("Generated PDF is too small to be valid.");
        }
        try (FileChannel input = FileChannel.open(path, StandardOpenOption.READ)) {
            ByteBuffer header = ByteBuffer.allocate(PDF_HEADER.length);
            input.read(header, 0);
            if (!java.util.Arrays.equals(header.array(), PDF_HEADER)) {
                throw new IOException("Generated PDF header is invalid.");
            }
            int tailLength = (int) Math.min(size, 1024);
            ByteBuffer tail = ByteBuffer.allocate(tailLength);
            input.read(tail, size - tailLength);
            String ending = new String(tail.array(), StandardCharsets.US_ASCII).trim();
            if (!ending.endsWith("%%EOF")) {
                throw new IOException("Generated PDF end marker is missing.");
            }
        }
    }
}
