package com.medpath.lis.common.api;

import com.medpath.lis.common.exception.InitialSetupAlreadyCompletedException;
import com.medpath.lis.common.exception.InvalidCredentialsException;
import com.medpath.lis.common.exception.UserStorageException;
import com.medpath.lis.patient.repository.ExcelPatientRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class GlobalExceptionHandler {
    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(InvalidCredentialsException.class)
    ProblemDetail handleInvalidCredentials(InvalidCredentialsException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.UNAUTHORIZED, exception.getMessage());
    }

    @ExceptionHandler(InitialSetupAlreadyCompletedException.class)
    ProblemDetail handleSetupConflict(InitialSetupAlreadyCompletedException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, exception.getMessage());
    }

    @ExceptionHandler({IllegalArgumentException.class, MethodArgumentNotValidException.class})
    ProblemDetail handleValidation(Exception exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Request validation failed.");
    }

    @ExceptionHandler(ExcelPatientRepository.DuplicatePatientException.class)
    ProblemDetail handleDuplicatePatient(ExcelPatientRepository.DuplicatePatientException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, exception.getMessage());
    }

    @ExceptionHandler(ExcelPatientRepository.StalePatientVersionException.class)
    ProblemDetail handleStalePatient(ExcelPatientRepository.StalePatientVersionException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, "The patient record has changed. Reload it before updating.");
    }

    @ExceptionHandler(ExcelPatientRepository.PatientWorkbookException.class)
    ProblemDetail handlePatientWorkbookFailure(ExcelPatientRepository.PatientWorkbookException exception) {
        log.error("Local patient workbook operation failed", exception);
        return ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR, "A local patient data storage error occurred.");
    }

    @ExceptionHandler(UserStorageException.class)
    ProblemDetail handleStorageFailure(UserStorageException exception) {
        log.error("Local user storage operation failed", exception);
        return ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR,
                "A local data storage error occurred.");
    }
}
