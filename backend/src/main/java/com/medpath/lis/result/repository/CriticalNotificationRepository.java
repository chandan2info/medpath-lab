package com.medpath.lis.result.repository;

import com.medpath.lis.result.domain.model.CriticalNotification;

public interface CriticalNotificationRepository {
    CriticalNotification record(CriticalNotification notification);
    boolean hasConfirmedNotification(String resultSetId);
}
