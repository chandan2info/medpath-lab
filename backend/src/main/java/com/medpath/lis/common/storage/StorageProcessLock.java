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
 * Holds an operating-system file lock for the lifetime of the backend process.
 * Offline maintenance commands must acquire the same lock before touching the
 * active data directory; a failed acquisition means the backend is running or
 * another maintenance operation owns the directory.
 */
public final class StorageProcessLock implements AutoCloseable {
    public static final String LOCK_FILE_NAME = ".medpath-application.lock";

    private final FileChannel channel;
    private final FileLock lock;

    public StorageProcessLock(StorageProperties storage) {
        try {
            Path root = storage.validateAndPrepareRoot();
            Path lockPath = root.resolve(LOCK_FILE_NAME);
            channel = FileChannel.open(lockPath, StandardOpenOption.CREATE, StandardOpenOption.WRITE);
            FileLock acquired;
            try {
                acquired = channel.tryLock();
            } catch (OverlappingFileLockException exception) {
                acquired = null;
            }
            if (acquired == null) {
                channel.close();
                throw new LocalStorageException("MedPath data directory is already in use by the backend or another maintenance process.");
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
