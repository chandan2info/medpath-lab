package com.medpath.lis.common.storage;

import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.exception.LocalStorageException;

import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.channels.OverlappingFileLockException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;

/**
 * Holds an operating-system lock beside (not inside) the data directory.
 * Keeping the lock outside the directory permits an offline maintenance
 * process to atomically rename the active directory during restore.
 */
public final class StorageProcessLock implements AutoCloseable {
    public static final String LOCK_FILE_NAME = ".medpath-application.lock";

    private final FileChannel channel;
    private final FileLock lock;

    public StorageProcessLock(StorageProperties storage) {
        try {
            Path root = storage.validateAndPrepareRoot();
            Path parent = root.getParent();
            if (parent == null || root.getFileName() == null) {
                throw new IOException("The MedPath data directory must have a parent directory.");
            }
            Files.createDirectories(parent);
            Path lockPath = parent.resolve(root.getFileName() + LOCK_FILE_NAME);
            channel = FileChannel.open(lockPath, StandardOpenOption.CREATE, StandardOpenOption.WRITE);
            FileLock acquired;
            try {
                acquired = channel.tryLock();
            } catch (OverlappingFileLockException exception) {
                acquired = null;
            }
            if (acquired == null) {
                channel.close();
                throw new LocalStorageException("MedPath data directory is already in use by the backend or another maintenance process.", null);
            }
            lock = acquired;
        } catch (IOException exception) {
            throw new LocalStorageException("Unable to acquire the MedPath data-directory process lock.", exception);
        }
    }

    @Override
    public void close() {
        try {
            if (lock.isValid()) lock.release();
            channel.close();
        } catch (IOException exception) {
            throw new LocalStorageException("Unable to release the MedPath data-directory process lock.", exception);
        }
    }
}
