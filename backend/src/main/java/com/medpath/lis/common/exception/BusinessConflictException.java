package com.medpath.lis.common.exception;

public class BusinessConflictException extends RuntimeException {
    protected BusinessConflictException() {
        super();
    }

    public BusinessConflictException(String message) {
        super(message);
    }
}
