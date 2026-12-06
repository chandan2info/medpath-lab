package com.medpath.lis.result.repository.infrastructure.excel;

import com.medpath.lis.common.storage.ExcelWorkbookWriter;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.medpath.lis.common.config.StorageProperties;
import com.medpath.lis.common.constants.StorageConstants;
import com.medpath.lis.common.exception.BusinessConflictException;
import com.medpath.lis.common.exception.BusinessValidationException;
import com.medpath.lis.result.constants.ResultConstants;
import com.medpath.lis.result.domain.model.LabResultSet;
import com.medpath.lis.result.domain.model.ResultValue;
import com.medpath.lis.result.domain.model.ResultValueHistory;
import com.medpath.lis.result.repository.ResultRepository;
import com.medpath.lis.specimen.repository.SpecimenRepository;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Repository;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;

@Repository
public class ExcelResultRepository implements ResultRepository {
    private static final String[] RESULT_HEADERS = {"id","specimenId","revision","status","version","valuesJson","createdAt","updatedAt","submittedAt","reviewedAt","reviewedBy","reviewNote"};
    private static final String[] HISTORY_HEADERS = {"resultSetId","revision","valueId","valueJson","changedAt","changedBy","reason"};
    private static final String[] EVENT_HEADERS = {"idempotencyKey","resultSetId","action","payloadHash","createdAt"};
    private final Path workbookPath;
    private final ObjectMapper mapper = new ObjectMapper();
    private final SpecimenRepository specimens;

    public ExcelResultRepository(StorageProperties storage, SpecimenRepository specimens) {
        this.workbookPath = storage.resolve(StorageConstants.DATA_DIRECTORY, ResultConstants.WORKBOOK_FILE_NAME);
        this.specimens = specimens;
    }

    @Override
    public synchronized LabResultSet workspace(String specimenId) {
        requireSpecimen(specimenId);
        return read().results().stream().filter(r -> r.specimenId().equals(specimenId))
                .max(Comparator.comparingInt(LabResultSet::revision)).orElseGet(() -> {
                    String now = Instant.now().toString();
                    return new LabResultSet(UUID.randomUUID().toString(), specimenId, 1, ResultConstants.DRAFT, 0,
                            List.of(), now, now, "", "", "", "");
                });
    }

    @Override
    public synchronized LabResultSet saveDraft(String specimenId, List<ResultValue> values, Long expectedVersion, String actor) {
        requireSpecimen(specimenId);
        validateValues(values);
        WorkbookData data = read();
        LabResultSet current = data.results().stream().filter(r -> r.specimenId().equals(specimenId))
                .max(Comparator.comparingInt(LabResultSet::revision)).orElse(null);
        String now = Instant.now().toString();
        if (current == null) {
            current = new LabResultSet(UUID.randomUUID().toString(), specimenId, 1, ResultConstants.DRAFT, 0,
                    List.of(), now, now, "", "", "", "");
        }
        if (current.status().equals(ResultConstants.SUBMITTED) || current.status().equals(ResultConstants.APPROVED)) {
            throw new BusinessConflictException("Submitted or approved results cannot be edited. Reopen the result set first.");
        }
        checkVersion(current, expectedVersion);
        List<ResultValue> normalized = values.stream().map(this::withId).toList();
        LabResultSet updated = new LabResultSet(current.id(), specimenId, current.revision(),
                ResultConstants.DRAFT, current.version() + 1, normalized, current.createdAt(), now, "", "", "", "");
        List<LabResultSet> results = new ArrayList<>(data.results());
        results.removeIf(r -> r.id().equals(updated.id()));
        results.add(updated);
        List<ResultValueHistory> history = new ArrayList<>(data.history());
        for (ResultValue value : normalized) {
            history.add(new ResultValueHistory(updated.id(), updated.revision(), value, now, actor, "draft-save"));
        }
        write(new WorkbookData(results, history, data.events()));
        return updated;
    }

    @Override
    public synchronized LabResultSet submit(String resultSetId, long expectedVersion, String key, String actor) {
        WorkbookData data = read();
        LabResultSet current = find(data, resultSetId);
        LabResultSet replay = replay(data, key, resultSetId, "submit", "");
        if (replay != null) return replay;
        checkVersion(current, expectedVersion);
        if (!current.status().equals(ResultConstants.DRAFT) || current.values().isEmpty()) {
            throw new BusinessValidationException("Only a non-empty draft result set can be submitted for validation.");
        }
        String now = Instant.now().toString();
        LabResultSet updated = copy(current, ResultConstants.SUBMITTED, current.version()+1, now, "", actor, "");
        List<LabResultSet> results = replace(data.results(), updated);
        write(new WorkbookData(results, data.history(), addEvent(data.events(), key, resultSetId, "submit", "")));
        return updated;
    }

    @Override
    public synchronized List<LabResultSet> list() {
        return read().results().stream().sorted(Comparator.comparing(LabResultSet::updatedAt).reversed()).toList();
    }

    @Override
    public synchronized List<LabResultSet> validationQueue() {
        return read().results().stream().filter(r -> r.status().equals(ResultConstants.SUBMITTED))
                .sorted(Comparator.comparing(LabResultSet::submittedAt)).toList();
    }

    @Override
    public synchronized Optional<LabResultSet> findById(String id) {
        return read().results().stream().filter(r -> r.id().equals(id)).findFirst();
    }

    @Override
    public synchronized List<ResultValueHistory> valueHistory(String valueId) {
        return read().history().stream().filter(h -> h.value().id().equals(valueId))
                .sorted(Comparator.comparing(ResultValueHistory::changedAt).reversed()).toList();
    }

    @Override
    public synchronized LabResultSet decide(String id, String decision, long expectedVersion, String note, String key, String actor) {
        WorkbookData data = read();
        LabResultSet current = find(data, id);
        String action = decision.toLowerCase(Locale.ROOT);
        LabResultSet replay = replay(data, key, id, action, note);
        if (replay != null) return replay;
        checkVersion(current, expectedVersion);
        if (!current.status().equals(ResultConstants.SUBMITTED)) throw new BusinessConflictException("Only submitted results can be reviewed.");
        if (!action.equals("approve") && !action.equals("return")) throw new BusinessValidationException("Unsupported result review decision.");
        if (action.equals("return") && (note == null || note.isBlank())) throw new BusinessValidationException("A correction note is required when returning results.");
        String now = Instant.now().toString();
        LabResultSet updated = new LabResultSet(current.id(), current.specimenId(), current.revision(),
                action.equals("approve") ? ResultConstants.APPROVED : ResultConstants.RETURNED,
                current.version()+1, current.values(), current.createdAt(), now, current.submittedAt(), now, actor, clean(note));
        write(new WorkbookData(replace(data.results(), updated), data.history(),
                addEvent(data.events(), key, id, action, hash(clean(note)))));
        return updated;
    }

    @Override
    public synchronized LabResultSet reopen(String id, long expectedVersion, String reason, String key, String actor) {
        WorkbookData data = read();
        LabResultSet current = find(data, id);
        LabResultSet replay = replay(data, key, id, "reopen", reason);
        if (replay != null) return replay;
        checkVersion(current, expectedVersion);
        if (!current.status().equals(ResultConstants.APPROVED)) throw new BusinessConflictException("Only approved results can be reopened.");
        if (reason == null || reason.isBlank()) throw new BusinessValidationException("A reason is required to reopen approved results.");
        String now = Instant.now().toString();
        LabResultSet updated = new LabResultSet(UUID.randomUUID().toString(), current.specimenId(),
                current.revision()+1, ResultConstants.DRAFT, 1, current.values(), now, now, "", "", actor, clean(reason));
        List<LabResultSet> results = new ArrayList<>(data.results());
        results.add(updated);
        write(new WorkbookData(results, data.history(), addEvent(data.events(), key, id, "reopen", hash(reason))));
        return updated;
    }

    @Override
    public synchronized List<ResultValue> criticalValues(String id) {
        return find(read(), id).values().stream().filter(v -> v.classification() != null &&
                (v.classification().equals("critical_low") || v.classification().equals("critical_high"))).toList();
    }

    private void requireSpecimen(String id) {
        if (id == null || id.isBlank() || specimens.findById(id).isEmpty()) throw new BusinessValidationException("A valid collected specimen is required.");
    }
    private void validateValues(List<ResultValue> values) {
        if (values == null) throw new BusinessValidationException("Result values are required.");
        Set<String> ids = new HashSet<>();
        for (ResultValue value : values) {
            if (value == null || value.analyteId() == null || value.analyteId().isBlank() || !ids.add(value.analyteId()))
                throw new BusinessValidationException("Each result must have a unique analyte ID.");
            if (!Set.of("numeric","text","boolean","coded").contains(value.valueKind()))
                throw new BusinessValidationException("Unsupported result value kind.");
            if (!Set.of("low","normal","high","critical_low","critical_high","unavailable","not_applicable").contains(value.classification()))
                throw new BusinessValidationException("Unsupported result classification.");
            if (value.valueKind().equals("numeric") && value.valueNumeric() != null && !Double.isFinite(value.valueNumeric()))
                throw new BusinessValidationException("Numeric result values must be finite.");
        }
    }
    private ResultValue withId(ResultValue value) {
        return new ResultValue(value.id() == null || value.id().isBlank() ? UUID.randomUUID().toString() : value.id(),
                value.analyteId(), value.valueKind(), value.valueNumeric(), clean(value.valueText()), value.valueBoolean(),
                clean(value.valueCode()), clean(value.unit()), clean(value.referenceText()), value.classification());
    }
    private void checkVersion(LabResultSet current, Long expected) {
        if (expected != null && current.version() != expected) throw new BusinessConflictException("The result set changed. Reload it before saving.");
    }
    private void checkVersion(LabResultSet current, long expected) { checkVersion(current, Long.valueOf(expected)); }
    private LabResultSet find(WorkbookData data, String id) {
        return data.results().stream().filter(r -> r.id().equals(id)).findFirst()
                .orElseThrow(() -> new com.medpath.lis.common.exception.ResourceNotFoundException("The result set does not exist."));
    }
    private LabResultSet copy(LabResultSet current, String status, long version, String submitted, String reviewed, String actor, String note) {
        return new LabResultSet(current.id(), current.specimenId(), current.revision(), status, version, current.values(),
                current.createdAt(), Instant.now().toString(), submitted, reviewed, actor, note);
    }
    private List<LabResultSet> replace(List<LabResultSet> source, LabResultSet updated) {
        List<LabResultSet> result = new ArrayList<>(source); result.removeIf(r -> r.id().equals(updated.id())); result.add(updated); return result;
    }
    private LabResultSet replay(WorkbookData data, String key, String id, String action, String payload) {
        if (key == null || key.isBlank()) throw new BusinessValidationException("Idempotency-Key is required.");
        for (Event event : data.events()) if (event.key().equals(key)) {
            if (!event.resultSetId().equals(id) || !event.action().equals(action) || !event.payloadHash().equals(hash(payload)))
                throw new BusinessConflictException("Idempotency key was reused with a different request.");
            return find(data, id);
        }
        return null;
    }
    private List<Event> addEvent(List<Event> events, String key, String id, String action, String payload) {
        if (key == null || key.isBlank()) throw new BusinessValidationException("Idempotency-Key is required.");
        List<Event> next = new ArrayList<>(events); next.add(new Event(key,id,action,hash(payload),Instant.now().toString())); return next;
    }
    private String hash(String value) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(clean(value).getBytes(java.nio.charset.StandardCharsets.UTF_8))); }
        catch (Exception ex) { throw new IllegalStateException("Unable to fingerprint result request.", ex); }
    }
    private String clean(String value) { return value == null ? "" : value.trim(); }

    private WorkbookData read() {
        if (!Files.exists(workbookPath)) return new WorkbookData(List.of(),List.of(),List.of());
        try (InputStream in=Files.newInputStream(workbookPath); Workbook workbook=new XSSFWorkbook(in)) {
            List<LabResultSet> results=new ArrayList<>();
            Sheet rs=workbook.getSheet(ResultConstants.RESULT_SHEET);
            if(rs!=null) for(int i=1;i<=rs.getLastRowNum();i++){Row row=rs.getRow(i);if(row==null)continue;
                List<ResultValue> values=mapper.readValue(cell(row,5),new TypeReference<List<ResultValue>>(){});
                results.add(new LabResultSet(cell(row,0),cell(row,1),integer(row,2),cell(row,3),number(row,4),values,
                        cell(row,6),cell(row,7),cell(row,8),cell(row,9),cell(row,10),cell(row,11)));}
            List<ResultValueHistory> history=new ArrayList<>();
            Sheet hs=workbook.getSheet(ResultConstants.HISTORY_SHEET);
            if(hs!=null) for(int i=1;i<=hs.getLastRowNum();i++){Row row=hs.getRow(i);if(row==null)continue;
                ResultValue value=mapper.readValue(cell(row,3),ResultValue.class);
                history.add(new ResultValueHistory(cell(row,0),integer(row,1),value,cell(row,4),cell(row,5),cell(row,6)));}
            List<Event> events=new ArrayList<>();
            Sheet es=workbook.getSheet(ResultConstants.EVENT_SHEET);
            if(es!=null) for(int i=1;i<=es.getLastRowNum();i++){Row row=es.getRow(i);if(row!=null)events.add(new Event(cell(row,0),cell(row,1),cell(row,2),cell(row,3),cell(row,4)));}
            return new WorkbookData(results,history,events);
        } catch(Exception ex){throw new com.medpath.lis.common.exception.LocalStorageException("Unable to read result workbook.",ex);}
    }
    private void write(WorkbookData data) {
        try {
            ExcelWorkbookWriter.write(workbookPath, output -> {
                try (Workbook workbook = new XSSFWorkbook()) {
                    Sheet resultsSheet = workbook.createSheet(ResultConstants.RESULT_SHEET);
                    writeHeader(resultsSheet, RESULT_HEADERS);
                    int row = 1;
                    for (LabResultSet result : data.results()) {
                        Row current = resultsSheet.createRow(row++);
                        String[] values = {result.id(), result.specimenId(), String.valueOf(result.revision()),
                                result.status(), String.valueOf(result.version()), mapper.writeValueAsString(result.values()),
                                result.createdAt(), result.updatedAt(), result.submittedAt(), result.reviewedAt(),
                                result.reviewedBy(), result.reviewNote()};
                        writeCells(current, values);
                    }
                    Sheet historySheet = workbook.createSheet(ResultConstants.HISTORY_SHEET);
                    writeHeader(historySheet, HISTORY_HEADERS);
                    row = 1;
                    for (ResultValueHistory history : data.history()) {
                        Row current = historySheet.createRow(row++);
                        writeCells(current, new String[]{history.resultSetId(), String.valueOf(history.revision()),
                                history.value().id(), mapper.writeValueAsString(history.value()), history.changedAt(),
                                history.changedBy(), history.reason()});
                    }
                    Sheet eventsSheet = workbook.createSheet(ResultConstants.EVENT_SHEET);
                    writeHeader(eventsSheet, EVENT_HEADERS);
                    row = 1;
                    for (Event event : data.events()) {
                        Row current = eventsSheet.createRow(row++);
                        writeCells(current, new String[]{event.key(), event.resultSetId(), event.action(),
                                event.payloadHash(), event.createdAt()});
                    }
                    workbook.write(output);
                }
            });
        } catch (Exception exception) {
            throw new com.medpath.lis.common.exception.LocalStorageException("Unable to save result workbook.", exception);
        }
    }
    private void writeHeader(Sheet sheet,String[] headers){Row row=sheet.createRow(0);writeCells(row,headers);}
    private void writeCells(Row row,String[] values){for(int i=0;i<values.length;i++)row.createCell(i,CellType.STRING).setCellValue(values[i]==null?"":values[i]);}
    private String cell(Row row,int index){Cell c=row.getCell(index);return c==null?"":c.toString();}
    private int integer(Row row,int index){return (int)number(row,index);}
    private long number(Row row,int index){try{return Long.parseLong(cell(row,index));}catch(Exception ex){return 0;}}
    private record Event(String key,String resultSetId,String action,String payloadHash,String createdAt){}
    private record WorkbookData(List<LabResultSet> results,List<ResultValueHistory> history,List<Event> events){}
}
