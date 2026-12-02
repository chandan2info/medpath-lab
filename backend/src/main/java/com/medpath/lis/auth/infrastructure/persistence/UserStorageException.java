package com.medpath.lis.auth.infrastructure.persistence;

public class UserStorageException extends RuntimeException {
    public UserStorageException(String message, Throwable cause) {
        super(message, cause);
    }
}
