-- REFERENCE DRAFT ONLY — DO NOT APPLY AS THE TARGET DEPLOYMENT MIGRATION.
-- The project's HLD/LLD target separate service-owned PostgreSQL databases,
-- no cross-service foreign keys, and BIGINT integer paise. This one-schema
-- draft does not meet those requirements. Split/reconcile into per-service
-- Flyway migrations and review before deployment. PostgreSQL 15+ syntax.

BEGIN;

CREATE SCHEMA IF NOT EXISTS medpath;
SET search_path TO medpath, public;

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE lab_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  code text NOT NULL,
  name text NOT NULL,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, code),
  UNIQUE (organization_id, id)
);

CREATE TABLE app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  idp_subject text NOT NULL,
  display_name text NOT NULL,
  email text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','locked','disabled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, idp_subject),
  UNIQUE (organization_id, id)
);

CREATE TABLE user_site_roles (
  organization_id uuid NOT NULL REFERENCES organizations(id),
  user_id uuid NOT NULL,
  site_id uuid NOT NULL,
  role_code text NOT NULL,
  granted_by uuid,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, site_id, role_code),
  FOREIGN KEY (organization_id, user_id) REFERENCES app_users(organization_id, id),
  FOREIGN KEY (organization_id, site_id) REFERENCES lab_sites(organization_id, id),
  FOREIGN KEY (organization_id, granted_by) REFERENCES app_users(organization_id, id)
);

CREATE TABLE patients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  patient_number text NOT NULL,
  given_name text NOT NULL,
  family_name text NOT NULL,
  date_of_birth date,
  administrative_sex text CHECK (administrative_sex IN ('female','male','other','unknown')),
  phone_e164 text,
  email text,
  address jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','merged','inactive')),
  merged_into_patient_id uuid REFERENCES patients(id),
  created_by uuid NOT NULL REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, patient_number),
  UNIQUE (organization_id, id)
);
CREATE INDEX patients_name_search_idx ON patients (organization_id, lower(family_name), lower(given_name));
CREATE INDEX patients_phone_idx ON patients (organization_id, phone_e164) WHERE phone_e164 IS NOT NULL;

CREATE TABLE patient_identifiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  patient_id uuid NOT NULL,
  system text NOT NULL,
  value text NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, patient_id) REFERENCES patients(organization_id, id),
  UNIQUE (organization_id, system, value)
);

CREATE TABLE visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  site_id uuid NOT NULL,
  patient_id uuid NOT NULL,
  visit_number text NOT NULL,
  visit_type text NOT NULL CHECK (visit_type IN ('walk_in','appointment','home_visit','referral')),
  referring_provider text,
  fasting_status text NOT NULL DEFAULT 'unknown' CHECK (fasting_status IN ('fasting','non_fasting','post_meal','unknown')),
  fasting_confirmed_at timestamptz,
  fasting_confirmed_by uuid REFERENCES app_users(id),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','completed','cancelled')),
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  created_by uuid NOT NULL REFERENCES app_users(id),
  FOREIGN KEY (organization_id, site_id) REFERENCES lab_sites(organization_id, id),
  FOREIGN KEY (organization_id, patient_id) REFERENCES patients(organization_id, id),
  UNIQUE (site_id, visit_number),
  UNIQUE (organization_id, id)
);
CREATE INDEX visits_patient_time_idx ON visits (organization_id, patient_id, opened_at DESC);
CREATE INDEX visits_site_worklist_idx ON visits (site_id, status, opened_at DESC);

CREATE TABLE catalog_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  code text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  name text NOT NULL,
  category text NOT NULL,
  specimen_type text NOT NULL,
  tube_type text NOT NULL,
  price_amount numeric(12,2) NOT NULL CHECK (price_amount >= 0),
  currency char(3) NOT NULL DEFAULT 'INR',
  tat_minutes integer CHECK (tat_minutes IS NULL OR tat_minutes >= 0),
  preparation jsonb NOT NULL DEFAULT '{}'::jsonb,
  effective_from timestamptz NOT NULL,
  effective_to timestamptz,
  status text NOT NULL CHECK (status IN ('draft','active','retired')),
  approved_by uuid REFERENCES app_users(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, code, version),
  UNIQUE (organization_id, id),
  CHECK (effective_to IS NULL OR effective_to > effective_from),
  CHECK ((status <> 'active') OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
CREATE INDEX catalog_tests_active_idx ON catalog_tests (organization_id, category, name) WHERE status = 'active';

CREATE TABLE catalog_analytes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  test_id uuid NOT NULL,
  code text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  name text NOT NULL,
  value_kind text NOT NULL CHECK (value_kind IN ('numeric','text','boolean','coded')),
  default_unit text,
  required boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL DEFAULT 0,
  effective_from timestamptz NOT NULL,
  effective_to timestamptz,
  FOREIGN KEY (organization_id, test_id) REFERENCES catalog_tests(organization_id, id),
  UNIQUE (organization_id, test_id, code, version),
  UNIQUE (organization_id, id),
  CHECK (effective_to IS NULL OR effective_to > effective_from)
);

CREATE TABLE reference_intervals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  analyte_id uuid NOT NULL,
  site_id uuid,
  method_code text,
  sex_applicability text NOT NULL DEFAULT 'any' CHECK (sex_applicability IN ('any','female','male','other')),
  age_min_days integer NOT NULL DEFAULT 0 CHECK (age_min_days >= 0),
  age_max_days integer,
  low_value numeric,
  high_value numeric,
  text_range text,
  unit text,
  effective_from timestamptz NOT NULL,
  effective_to timestamptz,
  status text NOT NULL CHECK (status IN ('draft','active','retired')),
  approved_by uuid REFERENCES app_users(id),
  approved_at timestamptz,
  FOREIGN KEY (organization_id, analyte_id) REFERENCES catalog_analytes(organization_id, id),
  FOREIGN KEY (organization_id, site_id) REFERENCES lab_sites(organization_id, id),
  UNIQUE (organization_id, id),
  CHECK (age_max_days IS NULL OR age_max_days >= age_min_days),
  CHECK (low_value IS NULL OR high_value IS NULL OR high_value >= low_value),
  CHECK (effective_to IS NULL OR effective_to > effective_from),
  CHECK ((status <> 'active') OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
CREATE INDEX reference_interval_lookup_idx ON reference_intervals (organization_id, analyte_id, status, effective_from, age_min_days, age_max_days);

CREATE TABLE lab_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  site_id uuid NOT NULL,
  visit_id uuid NOT NULL,
  order_number text NOT NULL,
  priority text NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine','urgent','stat')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','placed','in_progress','completed','cancelled')),
  notes text,
  placed_at timestamptz,
  created_by uuid NOT NULL REFERENCES app_users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, site_id) REFERENCES lab_sites(organization_id, id),
  FOREIGN KEY (organization_id, visit_id) REFERENCES visits(organization_id, id),
  UNIQUE (site_id, order_number),
  UNIQUE (organization_id, id)
);
CREATE INDEX lab_orders_worklist_idx ON lab_orders (site_id, status, priority, created_at DESC);

CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  order_id uuid NOT NULL,
  test_id uuid NOT NULL,
  test_code_snapshot text NOT NULL,
  test_name_snapshot text NOT NULL,
  catalog_version integer NOT NULL,
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  discount_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  status text NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered','in_progress','completed','cancelled')),
  preparation_ack jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, order_id) REFERENCES lab_orders(organization_id, id),
  FOREIGN KEY (organization_id, test_id) REFERENCES catalog_tests(organization_id, id),
  UNIQUE (organization_id, id)
);
CREATE INDEX order_items_order_idx ON order_items (order_id, status);

CREATE TABLE specimens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  site_id uuid NOT NULL,
  order_id uuid NOT NULL,
  visit_id uuid NOT NULL,
  accession_number text NOT NULL,
  barcode text NOT NULL,
  specimen_type text NOT NULL,
  tube_type text NOT NULL,
  status text NOT NULL DEFAULT 'expected' CHECK (status IN ('expected','collected','received','processing','results_entered','awaiting_validation','validated','rejected','cancelled')),
  collected_at timestamptz,
  collected_by uuid REFERENCES app_users(id),
  received_at timestamptz,
  received_by uuid REFERENCES app_users(id),
  rejection_reason text,
  recollects_specimen_id uuid REFERENCES specimens(id),
  notes text,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, site_id) REFERENCES lab_sites(organization_id, id),
  FOREIGN KEY (organization_id, order_id) REFERENCES lab_orders(organization_id, id),
  FOREIGN KEY (organization_id, visit_id) REFERENCES visits(organization_id, id),
  UNIQUE (site_id, accession_number),
  UNIQUE (organization_id, barcode),
  UNIQUE (organization_id, id)
);
CREATE INDEX specimens_worklist_idx ON specimens (site_id, status, created_at DESC);
CREATE INDEX specimens_order_idx ON specimens (order_id, status);

CREATE TABLE specimen_order_items (
  specimen_id uuid NOT NULL REFERENCES specimens(id),
  order_item_id uuid NOT NULL REFERENCES order_items(id),
  PRIMARY KEY (specimen_id, order_item_id)
);

CREATE TABLE result_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  specimen_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  status text NOT NULL CHECK (status IN ('draft','submitted','approved','returned','superseded')),
  entered_by uuid NOT NULL REFERENCES app_users(id),
  entered_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  method_code text,
  instrument_id text,
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','instrument','import')),
  note text,
  FOREIGN KEY (organization_id, specimen_id) REFERENCES specimens(organization_id, id),
  UNIQUE (specimen_id, revision),
  UNIQUE (organization_id, id)
);
CREATE INDEX result_sets_queue_idx ON result_sets (organization_id, status, submitted_at DESC);

CREATE TABLE result_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  result_set_id uuid NOT NULL,
  order_item_id uuid NOT NULL REFERENCES order_items(id),
  analyte_id uuid NOT NULL,
  interval_id uuid REFERENCES reference_intervals(id),
  value_kind text NOT NULL CHECK (value_kind IN ('numeric','text','boolean','coded')),
  value_numeric numeric,
  value_text text,
  value_boolean boolean,
  value_code text,
  unit text,
  reference_text_snapshot text,
  flag text NOT NULL CHECK (flag IN ('normal','high','low','critical','abnormal','unavailable','not_applicable')),
  measured_at timestamptz,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, result_set_id) REFERENCES result_sets(organization_id, id),
  FOREIGN KEY (organization_id, analyte_id) REFERENCES catalog_analytes(organization_id, id),
  UNIQUE (result_set_id, analyte_id),
  CHECK (
    (value_kind = 'numeric' AND value_numeric IS NOT NULL AND value_text IS NULL AND value_boolean IS NULL AND value_code IS NULL) OR
    (value_kind = 'text' AND value_text IS NOT NULL AND value_numeric IS NULL AND value_boolean IS NULL AND value_code IS NULL) OR
    (value_kind = 'boolean' AND value_boolean IS NOT NULL AND value_numeric IS NULL AND value_text IS NULL AND value_code IS NULL) OR
    (value_kind = 'coded' AND value_code IS NOT NULL AND value_numeric IS NULL AND value_text IS NULL AND value_boolean IS NULL)
  )
);
CREATE INDEX result_values_analyte_idx ON result_values (organization_id, analyte_id, recorded_at DESC);

CREATE TABLE validation_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  result_set_id uuid NOT NULL,
  reviewer_id uuid NOT NULL REFERENCES app_users(id),
  decision text NOT NULL CHECK (decision IN ('approved','returned')),
  reason_code text,
  note text,
  decided_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, result_set_id) REFERENCES result_sets(organization_id, id),
  UNIQUE (organization_id, id),
  CHECK (decision <> 'returned' OR (reason_code IS NOT NULL AND length(trim(reason_code)) > 0))
);
CREATE INDEX validation_review_history_idx ON validation_decisions (result_set_id, decided_at DESC);

CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  site_id uuid NOT NULL,
  visit_id uuid NOT NULL,
  order_id uuid NOT NULL,
  invoice_number text NOT NULL,
  currency char(3) NOT NULL DEFAULT 'INR',
  subtotal numeric(12,2) NOT NULL CHECK (subtotal >= 0),
  discount_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
  tax_total numeric(12,2) NOT NULL DEFAULT 0 CHECK (tax_total >= 0),
  total numeric(12,2) NOT NULL CHECK (total >= 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','partial','paid','void','credited')),
  issued_at timestamptz NOT NULL DEFAULT now(),
  issued_by uuid NOT NULL REFERENCES app_users(id),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  FOREIGN KEY (organization_id, site_id) REFERENCES lab_sites(organization_id, id),
  FOREIGN KEY (organization_id, visit_id) REFERENCES visits(organization_id, id),
  FOREIGN KEY (organization_id, order_id) REFERENCES lab_orders(organization_id, id),
  UNIQUE (site_id, invoice_number),
  UNIQUE (organization_id, order_id),
  UNIQUE (organization_id, id),
  CHECK (total = subtotal - discount_total + tax_total)
);

CREATE TABLE invoice_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  invoice_id uuid NOT NULL,
  order_item_id uuid REFERENCES order_items(id),
  description text NOT NULL,
  quantity numeric(10,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  discount_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  line_total numeric(12,2) NOT NULL CHECK (line_total >= 0),
  FOREIGN KEY (organization_id, invoice_id) REFERENCES invoices(organization_id, id),
  UNIQUE (organization_id, id)
);
CREATE INDEX invoice_lines_invoice_idx ON invoice_lines (invoice_id);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  invoice_id uuid NOT NULL,
  payment_number text NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'INR',
  method text NOT NULL CHECK (method IN ('cash','upi','card','bank_transfer','credit','gateway')),
  status text NOT NULL CHECK (status IN ('pending','settled','failed','voided','refunded')),
  provider_reference text,
  recorded_by uuid NOT NULL REFERENCES app_users(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, invoice_id) REFERENCES invoices(organization_id, id),
  UNIQUE (organization_id, payment_number),
  UNIQUE (organization_id, id)
);
CREATE INDEX payments_invoice_idx ON payments (invoice_id, recorded_at);

CREATE TABLE payment_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  payment_id uuid NOT NULL,
  adjustment_type text NOT NULL CHECK (adjustment_type IN ('refund','void','chargeback')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  reason text NOT NULL,
  provider_reference text,
  recorded_by uuid NOT NULL REFERENCES app_users(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, payment_id) REFERENCES payments(organization_id, id)
);

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  site_id uuid NOT NULL,
  visit_id uuid NOT NULL,
  order_id uuid NOT NULL,
  specimen_id uuid NOT NULL,
  result_set_id uuid NOT NULL,
  report_number text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  status text NOT NULL CHECK (status IN ('draft','finalized','superseded','void')),
  template_version text NOT NULL,
  object_key text,
  content_sha256 char(64),
  finalized_by uuid REFERENCES app_users(id),
  finalized_at timestamptz,
  supersedes_report_id uuid REFERENCES reports(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, site_id) REFERENCES lab_sites(organization_id, id),
  FOREIGN KEY (organization_id, visit_id) REFERENCES visits(organization_id, id),
  FOREIGN KEY (organization_id, order_id) REFERENCES lab_orders(organization_id, id),
  FOREIGN KEY (organization_id, specimen_id) REFERENCES specimens(organization_id, id),
  FOREIGN KEY (organization_id, result_set_id) REFERENCES result_sets(organization_id, id),
  UNIQUE (site_id, report_number, version),
  UNIQUE (organization_id, id),
  CHECK ((status <> 'finalized') OR (finalized_by IS NOT NULL AND finalized_at IS NOT NULL AND object_key IS NOT NULL AND content_sha256 IS NOT NULL))
);
CREATE INDEX reports_patient_timeline_idx ON reports (organization_id, visit_id, created_at DESC);

CREATE TABLE report_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  report_id uuid NOT NULL,
  channel text NOT NULL CHECK (channel IN ('portal','email','sms','print','other')),
  recipient_ref text,
  status text NOT NULL CHECK (status IN ('queued','sent','delivered','failed','cancelled')),
  provider_reference text,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  last_error_code text,
  requested_by uuid NOT NULL REFERENCES app_users(id),
  requested_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  FOREIGN KEY (organization_id, report_id) REFERENCES reports(organization_id, id),
  UNIQUE (organization_id, id)
);

CREATE TABLE audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  site_id uuid,
  actor_user_id uuid REFERENCES app_users(id),
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id uuid,
  outcome text NOT NULL CHECK (outcome IN ('success','denied','failure')),
  reason_code text,
  request_id text,
  source_ip inet,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, site_id) REFERENCES lab_sites(organization_id, id)
);
CREATE INDEX audit_resource_history_idx ON audit_events (organization_id, resource_type, resource_id, occurred_at DESC);
CREATE INDEX audit_actor_history_idx ON audit_events (organization_id, actor_user_id, occurred_at DESC);
CREATE INDEX audit_time_idx ON audit_events (occurred_at);

CREATE TABLE outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id),
  aggregate_type text NOT NULL,
  aggregate_id uuid NOT NULL,
  event_type text NOT NULL,
  event_version integer NOT NULL DEFAULT 1 CHECK (event_version > 0),
  payload jsonb NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error text
);
CREATE INDEX outbox_unpublished_idx ON outbox_events (occurred_at) WHERE published_at IS NULL;

-- Defense in depth for tenant isolation. The application must begin every
-- transaction with SET LOCAL medpath.organization_id = '<authorized UUID>'.
-- Runtime roles must not own these tables and must not have BYPASSRLS.
DO $$
DECLARE
  table_name text;
  tenant_tables text[] := ARRAY[
    'lab_sites','app_users','user_site_roles','patients','patient_identifiers',
    'visits','catalog_tests','catalog_analytes','reference_intervals',
    'lab_orders','order_items','specimens','result_sets','result_values',
    'validation_decisions','invoices','invoice_lines','payments',
    'payment_adjustments','reports','report_deliveries','audit_events','outbox_events'
  ];
BEGIN
  FOREACH table_name IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE medpath.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE medpath.%I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON medpath.%I USING (organization_id = NULLIF(current_setting(''medpath.organization_id'', true), '''')::uuid) WITH CHECK (organization_id = NULLIF(current_setting(''medpath.organization_id'', true), '''')::uuid)',
      table_name
    );
  END LOOP;
END $$;

COMMIT;
