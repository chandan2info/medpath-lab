package com.medpath.lis.common.exception;

public class InitialSetupAlreadyCompletedException extends RuntimeException {
    public InitialSetupAlreadyCompletedException() {
        super("Initial administrator has already been configured.");
    }
}
