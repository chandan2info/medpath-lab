package com.medpath.lis.common.exception;

/** Raised when a required local service resource is unavailable or not configured. */
public class ServiceUnavailableException extends RuntimeException {
    public ServiceUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
