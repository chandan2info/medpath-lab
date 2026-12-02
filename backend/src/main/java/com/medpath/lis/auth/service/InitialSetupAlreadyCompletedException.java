package com.medpath.lis.auth.service;

public class InitialSetupAlreadyCompletedException extends RuntimeException {
    public InitialSetupAlreadyCompletedException() {
        super("Initial administrator has already been configured.");
    }
}
