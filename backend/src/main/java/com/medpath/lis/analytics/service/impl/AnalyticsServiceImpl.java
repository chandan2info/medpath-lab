package com.medpath.lis.analytics.service.impl;

import com.medpath.lis.analytics.model.dto.AnalyticsSummaryDto;
import com.medpath.lis.analytics.model.dto.AnalyticsSummaryDto.*;
import com.medpath.lis.billing.domain.model.Invoice;
import com.medpath.lis.billing.domain.model.Payment;
import com.medpath.lis.billing.service.BillingService;
import com.medpath.lis.catalog.domain.model.TestDefinition;
import com.medpath.lis.catalog.service.TestCatalogService;
import com.medpath.lis.order.domain.model.LabOrder;
import com.medpath.lis.order.service.OrderService;
import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.domain.model.ResultValue;
import com.medpath.lis.result.service.ResultService;
import com.medpath.lis.specimen.domain.model.Specimen;
import com.medpath.lis.specimen.service.SpecimenService;
import com.medpath.lis.visit.domain.model.Visit;
import com.medpath.lis.visit.service.VisitService;
import org.springframework.stereotype.Service;

import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.function.Predicate;
import java.util.stream.Collectors;

/** Aggregates existing domain services; it owns no duplicate analytics persistence. */
@Service
public class AnalyticsServiceImpl implements com.medpath.lis.analytics.service.AnalyticsService {
    private final BillingService billing;
    private final OrderService orders;
    private final VisitService visits;
    private final SpecimenService specimens;
    private final ResultService results;
    private final TestCatalogService catalogue;

    public AnalyticsServiceImpl(BillingService billing, OrderService orders, VisitService visits,
            SpecimenService specimens, ResultService results, TestCatalogService catalogue) {
        this.billing = billing; this.orders = orders; this.visits = visits; this.specimens = specimens;
        this.results = results; this.catalogue = catalogue;
    }

    @Override
    public AnalyticsSummaryDto summarize(LocalDate from, LocalDate to, String department) {
        if (from == null || to == null || to.isBefore(from) || ChronoUnit.DAYS.between(from, to) > 366)
            throw new IllegalArgumentException("Analytics date range must be valid and no longer than 367 days.");
        Predicate<String> inRange = value -> inDateRange(value, from, to);
        List<LabOrder> allOrders = orders.findAllPlaced();
        List<LabOrder> scopedOrders = allOrders.stream().filter(o -> inRange.test(o.createdAt())).toList();
        List<Specimen> allSamples = specimens.queue(null, null, null);
        List<Specimen> scopedSamples = allSamples.stream().filter(s -> inRange.test(s.collectedAt())).toList();
        Set<String> scopedSampleIds = scopedSamples.stream().map(Specimen::id).collect(Collectors.toSet());
        List<LabResultSet> scopedResults = results.list().stream()
                .filter(result -> scopedSampleIds.contains(result.specimenId())).toList();
                Map<String, TestDefinition> testById = catalogue.findActive().stream()
                .collect(Collectors.toMap(TestDefinition::id, t -> t, (a,b) -> a));
        Map<String, Visit> visitById = visits.findAll().stream()
                .collect(Collectors.toMap(Visit::id, v -> v, (a,b) -> a));
        List<String> departments = testById.values().stream().map(TestDefinition::category)
                .filter(category -> category != null && !category.isBlank()).distinct().sorted().toList();
        Set<String> departmentTests = testById.values().stream()
                .filter(t -> department == null || department.isBlank() || "all".equalsIgnoreCase(department)
                        || department.equalsIgnoreCase(t.category()))
                .map(TestDefinition::id).collect(Collectors.toSet());
        boolean allDepartments = department == null || department.isBlank() || "all".equalsIgnoreCase(department);
        List<LabOrder> filteredOrders = allDepartments ? scopedOrders
                : scopedOrders.stream().filter(o -> o.testIds().stream().anyMatch(departmentTests::contains)).toList();
        List<Specimen> filteredSamples = allDepartments ? scopedSamples
                : scopedSamples.stream().filter(s -> s.testIds().stream().anyMatch(departmentTests::contains)).toList();
        Map<String, LabOrder> allOrdersById = allOrders.stream()
                .collect(Collectors.toMap(LabOrder::id, order -> order, (a,b) -> a));
        List<Invoice> financialInvoices = billing.findAllInvoices().stream()
                .filter(invoice -> {
                    LabOrder linkedOrder = allOrdersById.get(invoice.orderId());
                    return allDepartments || (linkedOrder != null
                            && linkedOrder.testIds().stream().anyMatch(departmentTests::contains));
                }).toList();
        long outstanding = financialInvoices.stream().mapToLong(Invoice::balancePaise).sum();
        Set<String> financialInvoiceIds = financialInvoices.stream().map(Invoice::id).collect(Collectors.toSet());
        long received = billing.paymentHistoryForInvoices(financialInvoiceIds).stream()
                .filter(p -> "settled".equalsIgnoreCase(p.status()) && inRange.test(p.recordedAt()))
                .mapToLong(Payment::amountPaise).sum();

        Set<String> sampleIds = filteredSamples.stream().map(Specimen::id).collect(Collectors.toSet());
        List<LabResultSet> filteredResults = scopedResults.stream().filter(r -> sampleIds.contains(r.specimenId())).toList();
        Set<String> deliveredSampleIds = allSamples.stream()
                .filter(sample -> "dispatched".equals(sample.status()) && inRange.test(sample.statusChangedAt()))
                .filter(sample -> allDepartments || sample.testIds().stream().anyMatch(departmentTests::contains))
                .map(Specimen::id).collect(Collectors.toSet());

        Set<String> collectedOrderIds = filteredSamples.stream().map(Specimen::orderId).collect(Collectors.toSet());
        int pendingCollection = (int) filteredOrders.stream().filter(o -> !collectedOrderIds.contains(o.id())).count();
        Set<String> validationSampleIds = results.validationQueue().stream()
                .filter(result -> sampleIds.contains(result.specimenId()))
                .map(LabResultSet::specimenId).collect(Collectors.toSet());
        int processing = (int) filteredSamples.stream()
                .filter(s -> Set.of("received","processing","results_entered","correction_required").contains(s.status()))
                .filter(s -> !validationSampleIds.contains(s.id())).count();
        int awaitingValidation = validationSampleIds.size();
        Set<String> dispatchedSampleIds = filteredSamples.stream().filter(s -> "dispatched".equals(s.status()))
                .map(Specimen::id).collect(Collectors.toSet());
        int ready = (int) filteredResults.stream()
                .filter(result -> "approved".equalsIgnoreCase(result.status()))
                .map(LabResultSet::specimenId).distinct()
                .filter(id -> !dispatchedSampleIds.contains(id)).count();
        int dispatched = dispatchedSampleIds.size();
        int completedReports = deliveredSampleIds.size();
        int critical = (int) filteredResults.stream().filter(r -> r.values().stream().anyMatch(this::isCritical)).count();

        List<DepartmentTat> departmentTat = buildDepartmentTat(filteredSamples, testById, department);
        Long averageTat = averageSpecimenTatMinutes(filteredSamples);
        int processed = processing + awaitingValidation + ready + dispatched;
        int collectionRate = filteredOrders.isEmpty() ? 0 : Math.min(100, Math.round(filteredSamples.size() * 100f / filteredOrders.size()));
        List<TrendPoint> trend = buildTrend(from, to, filteredSamples);
        List<StatusSlice> statuses = List.of(
                new StatusSlice("pending", "Awaiting collection", pendingCollection),
                new StatusSlice("processing", "Processing", processing),
                new StatusSlice("validation", "Awaiting validation", awaitingValidation),
                new StatusSlice("ready", "Ready for report", ready),
                new StatusSlice("completed", "Reports dispatched", (int) filteredSamples.stream().filter(s -> "dispatched".equals(s.status())).count()));
        List<TopTest> topTests = buildTopTests(filteredOrders, testById, department);
        List<ReferringProvider> referrers = buildReferrers(filteredOrders, visitById);
        List<Alert> alerts = List.of(
                new Alert("collection", pendingCollection > 0 ? "warning" : "success", "Samples awaiting collection",
                        "Orders placed but specimens have not yet been collected.", pendingCollection),
                new Alert("validation", awaitingValidation > 0 ? "warning" : "success", "Results pending validation",
                        "Submitted results waiting for authorized review.", awaitingValidation),
                new Alert("critical", critical > 0 ? "critical" : "success", "Critical result sets",
                        "Result sets containing a critical classification.", critical));
        return new AnalyticsSummaryDto(from.toString(), to.toString(), department == null ? "all" : department, departments,
                filteredOrders.size(), filteredSamples.size(), processed, completedReports, received, outstanding,
                collectionRate, averageTat, critical, trend, statuses, departmentTat, topTests, referrers, alerts);
    }

    private boolean isCritical(ResultValue value) {
        return "critical_low".equalsIgnoreCase(value.classification()) || "critical_high".equalsIgnoreCase(value.classification());
    }

    private List<DepartmentTat> buildDepartmentTat(List<Specimen> samples, Map<String, TestDefinition> tests, String department) {
        Map<String, double[]> aggregate = new TreeMap<>();
        for (Specimen sample : samples) {
            if (!Set.of("validated","report_generated","dispatched").contains(sample.status())) continue;
            long minutes = elapsedMinutes(sample.collectedAt(), sample.statusChangedAt());
            if (minutes < 0) continue;
            for (String testId : sample.testIds()) {
                TestDefinition test = tests.get(testId);
                if (test == null) continue;
                String name = Optional.ofNullable(test.category()).filter(s -> !s.isBlank()).orElse("Other");
                if (department != null && !department.isBlank() && !"all".equalsIgnoreCase(department) && !department.equalsIgnoreCase(name)) continue;
                double[] value = aggregate.computeIfAbsent(name, ignored -> new double[3]);
                value[0] += minutes; value[1] += 1; value[2] += test.tatHours() * 60d;
            }
        }
        return aggregate.entrySet().stream().map(e -> new DepartmentTat(e.getKey(), (int)e.getValue()[1],
                e.getValue()[0] / e.getValue()[1] / 60d, e.getValue()[2] / e.getValue()[1] / 60d)).toList();
    }

    private Long averageSpecimenTatMinutes(List<Specimen> samples) {
        List<Long> durations = samples.stream()
                .filter(sample -> Set.of("report_generated", "dispatched").contains(sample.status()))
                .map(sample -> elapsedMinutes(sample.collectedAt(), sample.statusChangedAt()))
                .filter(minutes -> minutes >= 0).toList();
        return durations.isEmpty() ? null
                : Math.round(durations.stream().mapToLong(Long::longValue).average().orElse(0));
    }

    private Long averageTatMinutes(List<DepartmentTat> values) {
        if (values.isEmpty()) return null;
        double weighted = values.stream().mapToDouble(v -> v.averageHours() * 60 * v.samples()).sum();
        int count = values.stream().mapToInt(DepartmentTat::samples).sum();
        return count == 0 ? null : Math.round(weighted / count);
    }

    private List<TopTest> buildTopTests(List<LabOrder> orders, Map<String, TestDefinition> tests, String department) {
        Map<String, Integer> counts = new HashMap<>();
        for (LabOrder order : orders) for (String id : order.testIds()) {
            TestDefinition test = tests.get(id);
            if (test == null) continue;
            if (department != null && !department.isBlank() && !"all".equalsIgnoreCase(department)
                    && !department.equalsIgnoreCase(test.category())) continue;
            counts.merge(id, 1, Integer::sum);
        }
        return counts.entrySet().stream().sorted(Map.Entry.<String,Integer>comparingByValue().reversed()).limit(5)
                .map(e -> { TestDefinition t = tests.get(e.getKey()); return new TopTest(t.id(), t.name(), e.getValue(), t.pricePaise() * e.getValue()); }).toList();
    }

    private List<ReferringProvider> buildReferrers(List<LabOrder> orders, Map<String, Visit> visits) {
        Map<String, long[]> counts = new HashMap<>();
        for (LabOrder order : orders) {
            Visit visit = visits.get(order.visitId());
            String name = visit == null || visit.referringDoctor() == null || visit.referringDoctor().isBlank()
                    ? "Self / Walk-in" : visit.referringDoctor().trim();
            long[] v = counts.computeIfAbsent(name, ignored -> new long[2]);
            v[0]++; v[1] += order.totalPaise();
        }
        return counts.entrySet().stream().sorted((a,b) -> Long.compare(b.getValue()[0], a.getValue()[0])).limit(5)
                .map(e -> new ReferringProvider(e.getKey(), (int)e.getValue()[0], e.getValue()[1])).toList();
    }

    private List<TrendPoint> buildTrend(LocalDate from, LocalDate to, List<Specimen> samples) {
        long days = ChronoUnit.DAYS.between(from, to) + 1;
        int bucketSize = Math.max(1, (int)Math.ceil(days / 31d));
        List<TrendPoint> values = new ArrayList<>();
        for (LocalDate start = from; !start.isAfter(to); start = start.plusDays(bucketSize)) {
            LocalDate end = start.plusDays(bucketSize - 1L);
            if (end.isAfter(to)) end = to;
            final LocalDate bucketStart = start, bucketEnd = end;
            List<Specimen> group = samples.stream().filter(s -> {
                LocalDate date = dateOf(s.collectedAt());
                return date != null && !date.isBefore(bucketStart) && !date.isAfter(bucketEnd);
            }).toList();
            String label = days <= 7
                    ? start.getDayOfWeek().getDisplayName(java.time.format.TextStyle.SHORT, Locale.ENGLISH)
                    : start.format(java.time.format.DateTimeFormatter.ofPattern("dd MMM", Locale.ENGLISH));
            List<Long> completedTat = group.stream()
                    .filter(s -> Set.of("validated", "report_generated", "dispatched").contains(s.status()))
                    .map(s -> elapsedMinutes(s.collectedAt(), s.statusChangedAt()))
                    .filter(minutes -> minutes >= 0).toList();
            Long average = completedTat.isEmpty() ? null
                    : Math.round(completedTat.stream().mapToLong(Long::longValue).average().orElse(0));
            values.add(new TrendPoint(label, group.size(), average));
        }
        return values;
    }

    private boolean inDateRange(String value, LocalDate from, LocalDate to) {
        LocalDate date = dateOf(value);
        return date != null && !date.isBefore(from) && !date.isAfter(to);
    }
    private LocalDate dateOf(String value) {
        if (value == null || value.isBlank()) return null;
        try { return Instant.parse(value).atZone(ZoneOffset.UTC).toLocalDate(); } catch (Exception ignored) {}
        try { return OffsetDateTime.parse(value).toLocalDate(); } catch (Exception ignored) {}
        try { return LocalDateTime.parse(value).toLocalDate(); } catch (Exception ignored) {}
        try { return LocalDate.parse(value); } catch (Exception ignored) {}
        return null;
    }
    private long elapsedMinutes(String start, String end) {
        Instant a = instantOf(start), b = instantOf(end);
        if (a == null || b == null || b.isBefore(a)) return -1;
        return Duration.between(a, b).toMinutes();
    }
    private Instant instantOf(String value) {
        if (value == null || value.isBlank()) return null;
        try { return Instant.parse(value); } catch (Exception ignored) {}
        try { return OffsetDateTime.parse(value).toInstant(); } catch (Exception ignored) {}
        try { return LocalDateTime.parse(value).toInstant(ZoneOffset.UTC); } catch (Exception ignored) {}
        try { return LocalDate.parse(value).atStartOfDay().toInstant(ZoneOffset.UTC); } catch (Exception ignored) {}
        return null;
    }
}
