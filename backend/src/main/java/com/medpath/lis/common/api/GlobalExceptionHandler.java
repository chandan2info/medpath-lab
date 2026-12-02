package com.medpath.lis.common.api;

import com.medpath.lis.common.exception.BusinessConflictException;
import com.medpath.lis.common.exception.BusinessValidationException;
import com.medpath.lis.common.exception.InitialSetupAlreadyCompletedException;
import com.medpath.lis.common.exception.InvalidCredentialsException;
import com.medpath.lis.common.exception.LocalStorageException;
import com.medpath.lis.common.exception.ResourceNotFoundException;
import com.medpath.lis.common.exception.UserStorageException;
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

    @ExceptionHandler(ResourceNotFoundException.class)
    ProblemDetail handleNotFound(ResourceNotFoundException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, exception.getMessage());
    }

    @ExceptionHandler(BusinessConflictException.class)
    ProblemDetail handleBusinessConflict(BusinessConflictException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, exception.getMessage());
    }

    @ExceptionHandler(BusinessValidationException.class)
    ProblemDetail handleBusinessValidation(BusinessValidationException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, exception.getMessage());
    }

    @ExceptionHandler({LocalStorageException.class, UserStorageException.class})
    ProblemDetail handleStorageFailure(RuntimeException exception) {
        log.error("Local LIS storage operation failed", exception);
        return ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR,
                "A local LIS data storage error occurred. No successful save was confirmed.");
    }
}
