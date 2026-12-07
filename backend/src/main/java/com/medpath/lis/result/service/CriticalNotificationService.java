package com.medpath.lis.result.service;

import com.medpath.lis.common.exception.BusinessValidationException;
import com.medpath.lis.result.domain.model.CriticalNotification;
import com.medpath.lis.result.repository.CriticalNotificationRepository;
import org.springframework.stereotype.Service;
import java.time.Instant;
import java.util.stream.Collectors;

@Service
public class CriticalNotificationService {
    private final ResultService results;
    private final CriticalNotificationRepository notifications;

    public CriticalNotificationService(ResultService results, CriticalNotificationRepository notifications) {
        this.results = results;
        this.notifications = notifications;
    }

    public String notificationState(String resultSetId) {
        return notifications.hasConfirmedNotification(resultSetId) ? "manual-phone-confirmed" : "not-notified";
    }

    public CriticalNotification confirmPhoneCall(String resultSetId, String recipient, String notes,
            boolean confirmed, String idempotencyKey, String actor) {
        if (!confirmed) throw new BusinessValidationException("Confirm that the recipient was contacted before recording the notification.");
        if (recipient == null || recipient.isBlank()) throw new BusinessValidationException("A recipient name or phone reference is required.");
        if (idempotencyKey == null || idempotencyKey.isBlank()) throw new BusinessValidationException("Idempotency-Key is required.");
        var result = results.review(resultSetId);
        var critical = results.criticalValues(resultSetId);
        if (critical.isEmpty()) throw new BusinessValidationException("This result set has no saved critical values.");
        String summary = critical.stream().map(value -> value.analyteId() + "=" +
                (value.valueNumeric() != null ? value.valueNumeric() : value.valueText() != null ? value.valueText() : value.valueCode()) +
                (value.unit() == null || value.unit().isBlank() ? "" : " " + value.unit()))
                .collect(Collectors.joining("; "));
        return notifications.record(new CriticalNotification(
                java.util.UUID.randomUUID().toString(), resultSetId, result.specimenId(), summary,
                recipient.trim(), "phone", notes == null ? "" : notes.trim(), Instant.now().toString(),
                actor, idempotencyKey));
    }
}
