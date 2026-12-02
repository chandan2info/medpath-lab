package com.medpath.lis.common.api;

import com.medpath.lis.common.exception.InitialSetupAlreadyCompletedException;
import com.medpath.lis.common.exception.InvalidCredentialsException;
import com.medpath.lis.common.exception.UserStorageException;
import com.medpath.lis.patient.repository.infrastructure.excel.ExcelPatientRepository;
import com.medpath.lis.visit.repository.infrastructure.excel.ExcelVisitRepository;
import com.medpath.lis.catalog.repository.infrastructure.excel.ExcelTestCatalogRepository;
import com.medpath.lis.order.repository.infrastructure.excel.ExcelOrderRepository;
import com.medpath.lis.billing.repository.infrastructure.excel.ExcelBillingRepository;
import com.medpath.lis.specimen.repository.infrastructure.excel.ExcelSpecimenRepository;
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
    @ExceptionHandler({ExcelVisitRepository.UnknownPatientException.class, ExcelOrderRepository.UnknownVisitException.class,
            ExcelBillingRepository.UnknownOrderException.class, ExcelBillingRepository.UnknownInvoiceException.class})
    ProblemDetail handleWorkflowNotFound(RuntimeException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, exception.getMessage());
    }

    @ExceptionHandler({ExcelVisitRepository.VisitWorkbookException.class,
            ExcelTestCatalogRepository.TestCatalogWorkbookException.class,
            ExcelOrderRepository.OrderWorkbookException.class,
            ExcelBillingRepository.BillingWorkbookException.class})
    ProblemDetail handleWorkflowWorkbookFailure(RuntimeException exception) {
        log.error("Local LIS workbook operation failed", exception);
        return ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR,
                "A local LIS data storage error occurred. No successful save was confirmed.");
    }

    @ExceptionHandler({ExcelOrderRepository.UnknownTestException.class, ExcelOrderRepository.InvalidOrderException.class,
            ExcelBillingRepository.InvalidPaymentException.class})
    ProblemDetail handleWorkflowValidation(RuntimeException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, exception.getMessage());
    }

    @ExceptionHandler({ExcelSpecimenRepository.UnknownOrderException.class,
            ExcelSpecimenRepository.UnknownPatientException.class,
            ExcelSpecimenRepository.SpecimenNotFoundException.class})
    ProblemDetail handleSpecimenNotFound(RuntimeException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, exception.getMessage());
    }

    @ExceptionHandler(ExcelSpecimenRepository.PaymentRequiredException.class)
    ProblemDetail handlePaymentRequired(ExcelSpecimenRepository.PaymentRequiredException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, exception.getMessage());
    }

    @ExceptionHandler({ExcelSpecimenRepository.InvalidSpecimenTransitionException.class,
            ExcelSpecimenRepository.UnknownTestException.class})
    ProblemDetail handleSpecimenValidation(RuntimeException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, exception.getMessage());
    }

    @ExceptionHandler(ExcelSpecimenRepository.StaleSpecimenVersionException.class)
    ProblemDetail handleStaleSpecimen(ExcelSpecimenRepository.StaleSpecimenVersionException exception) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, exception.getMessage());
    }

    @ExceptionHandler(ExcelSpecimenRepository.SpecimenWorkbookException.class)
    ProblemDetail handleSpecimenWorkbookFailure(ExcelSpecimenRepository.SpecimenWorkbookException exception) {
        log.error("Local specimen workbook operation failed", exception);
        return ProblemDetail.forStatusAndDetail(HttpStatus.INTERNAL_SERVER_ERROR,
                "A local specimen storage error occurred. No successful save was confirmed.");
    }

}
