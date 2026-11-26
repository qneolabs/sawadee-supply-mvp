-- ============================================================================
-- Sawadee Supply — China–Thailand sourcing agency
-- PostgreSQL 15+ schema
--
-- Design rules:
--   * THB is the reporting currency for landed cost.
--   * Money is NUMERIC, never floating point.
--   * FX convention: fx_rate_to_thb = THB per 1 unit of the source currency.
--   * One engagement has exactly one factory, negotiation, order, inspection,
--     and no-rebate declaration.  Child tables are UNIQUE(engagement_id).
--   * "duty_basis" is the customs value (normally CIF).  It is a base for duty
--     and VAT, not an additional cost line.  See the cost formula on orders.
-- ============================================================================

-- Canonical initial migration for the schema in database/schema.sql.
-- Prisma's migration engine supplies the transaction and migration history.
CREATE SCHEMA IF NOT EXISTS sawadee;
SET search_path = sawadee, public;

-- ---------------------------------------------------------------------------
-- Enumerated values
-- ---------------------------------------------------------------------------
CREATE TYPE engagement_status AS ENUM (
  'draft',
  'sourcing',
  'negotiating',
  'ordered',
  'inspecting',
  'declared',
  'closed',
  'cancelled'
);

CREATE TYPE incoterm_code AS ENUM (
  'EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF',
  'CPT', 'CIP', 'DAP', 'DPU', 'DDP'
);

CREATE TYPE negotiation_status AS ENUM (
  'draft',
  'quoted',
  'counter_offered',
  'agreed',
  'rejected',
  'expired'
);

CREATE TYPE order_status AS ENUM (
  'draft',
  'placed',
  'in_production',
  'ready_to_ship',
  'shipped',
  'arrived',
  'customs_cleared',
  'delivered',
  'cancelled'
);

CREATE TYPE inspection_kind AS ENUM (
  'pre_production',
  'during_production',
  'pre_shipment',
  'container_loading'
);

CREATE TYPE inspection_result AS ENUM (
  'pending',
  'passed',
  'passed_with_findings',
  'failed',
  'not_applicable'
);

CREATE TYPE fee_method AS ENUM (
  'percentage',
  'fixed'
);

CREATE TYPE duty_basis_kind AS ENUM (
  'cif',
  'customs_assessed',
  'other'
);

-- ---------------------------------------------------------------------------
-- Factory master data
-- A factory can be used by many engagements; the engagement points at one.
-- ---------------------------------------------------------------------------
CREATE TABLE factories (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  factory_code        text UNIQUE,
  legal_name_en       text NOT NULL CHECK (btrim(legal_name_en) <> ''),
  legal_name_zh       text,
  uscc                char(18) UNIQUE
                      CHECK (uscc IS NULL OR uscc ~ '^[0-9A-Z]{18}$'),
  country_code        char(2) NOT NULL DEFAULT 'CN'
                      CHECK (country_code ~ '^[A-Z]{2}$'),
  province            text,
  city                text,
  address             text,
  contact_name        text,
  contact_email       text
                      CHECK (
                        contact_email IS NULL
                        OR contact_email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
                      ),
  contact_phone       text,
  is_verified         boolean NOT NULL DEFAULT false,
  verified_on         date,
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT factories_verified_date
    CHECK (NOT is_verified OR verified_on IS NOT NULL)
);

COMMENT ON TABLE factories IS
  'Factory master record. An engagement selects exactly one factory.';
COMMENT ON COLUMN factories.uscc IS
  'Unified Social Credit Code (China), 18 characters.';

-- ---------------------------------------------------------------------------
-- Engagement
-- ---------------------------------------------------------------------------
CREATE TABLE engagements (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_no       text NOT NULL UNIQUE CHECK (btrim(engagement_no) <> ''),
  title               text NOT NULL CHECK (btrim(title) <> ''),
  client_name         text NOT NULL CHECK (btrim(client_name) <> ''),
  client_reference    text,
  factory_id          uuid NOT NULL REFERENCES factories (id) ON DELETE RESTRICT,
  status              engagement_status NOT NULL DEFAULT 'draft',
  incoterm            incoterm_code NOT NULL DEFAULT 'FOB',
  incoterm_location   text,
  opened_on           date NOT NULL DEFAULT current_date,
  closed_on           date,
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT engagements_id_factory_uk UNIQUE (id, factory_id),
  CONSTRAINT engagements_closed_after_opened
    CHECK (closed_on IS NULL OR closed_on >= opened_on)
);

CREATE INDEX engagements_factory_idx ON engagements (factory_id);
CREATE INDEX engagements_status_idx ON engagements (status);

COMMENT ON TABLE engagements IS
  'Commercial sourcing engagement. Owns one negotiation, order, inspection, and declaration.';
COMMENT ON COLUMN engagements.factory_id IS
  'The single factory for this engagement; a factory may serve many engagements.';

-- ---------------------------------------------------------------------------
-- Negotiation (1:1 with engagement)
-- ---------------------------------------------------------------------------
CREATE TABLE negotiations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id       uuid NOT NULL UNIQUE
                      REFERENCES engagements (id) ON DELETE CASCADE,
  round_no            integer NOT NULL DEFAULT 1 CHECK (round_no > 0),
  status              negotiation_status NOT NULL DEFAULT 'draft',
  quoted_currency     char(3) NOT NULL DEFAULT 'CNY'
                      CHECK (quoted_currency ~ '^[A-Z]{3}$'),
  quoted_unit_price   numeric(18,4)
                      CHECK (quoted_unit_price IS NULL OR quoted_unit_price > 0),
  quoted_quantity     numeric(18,3)
                      CHECK (quoted_quantity IS NULL OR quoted_quantity > 0),
  target_unit_price   numeric(18,4)
                      CHECK (target_unit_price IS NULL OR target_unit_price > 0),
  agreed_unit_price   numeric(18,4)
                      CHECK (agreed_unit_price IS NULL OR agreed_unit_price > 0),
  agreed_quantity     numeric(18,3)
                      CHECK (agreed_quantity IS NULL OR agreed_quantity > 0),
  incoterm            incoterm_code NOT NULL DEFAULT 'FOB',
  incoterm_location   text,
  payment_terms       text,
  lead_time_days      integer CHECK (lead_time_days IS NULL OR lead_time_days >= 0),
  sample_approved     boolean NOT NULL DEFAULT false,
  sample_reference    text,
  agreed_on           date,
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT negotiations_agreed_fields CHECK (
    status <> 'agreed'
    OR (
      agreed_unit_price IS NOT NULL
      AND agreed_quantity IS NOT NULL
      AND agreed_on IS NOT NULL
    )
  )
);

COMMENT ON TABLE negotiations IS
  'Single negotiation record per engagement, including quote and agreed terms.';

-- ---------------------------------------------------------------------------
-- Order (1:1 with engagement)
--
-- Landed cost formula (all amounts in THB):
--   goods        = invoice_amount * fx_rate_to_thb
--   sawadee_fee  = percentage of goods (or fixed THB amount)
--   freight      = freight_amount * freight_fx_rate_to_thb
--   insurance    = insurance_amount * insurance_fx_rate_to_thb
--   duty_basis   = customs value, normally CIF (a base, not an addend)
--   duty         = duty_basis * duty_rate
--   vat          = (duty_basis + duty + excise_amount) * vat_rate
--   landed_cost  = goods + sawadee_fee + freight + insurance + duty + vat + other
--
-- invoice_amount is the goods value only.  If a supplier invoice bundles
-- freight or insurance, split it before inserting so those amounts are not
-- counted twice.
-- ---------------------------------------------------------------------------
CREATE TABLE orders (
  id                              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id                   uuid NOT NULL UNIQUE
                                  REFERENCES engagements (id) ON DELETE RESTRICT,
  order_no                        text NOT NULL UNIQUE CHECK (btrim(order_no) <> ''),
  order_date                      date NOT NULL DEFAULT current_date,
  status                          order_status NOT NULL DEFAULT 'draft',
  incoterm                        incoterm_code NOT NULL DEFAULT 'FOB',
  incoterm_location               text,

  -- Factory invoice / goods value
  factory_invoice_no              text NOT NULL CHECK (btrim(factory_invoice_no) <> ''),
  factory_invoice_date            date NOT NULL,
  invoice_currency                char(3) NOT NULL DEFAULT 'CNY'
                                  CHECK (invoice_currency ~ '^[A-Z]{3}$'),
  invoice_amount                  numeric(18,2) NOT NULL CHECK (invoice_amount > 0),
  fx_rate_to_thb                  numeric(18,8) NOT NULL CHECK (fx_rate_to_thb > 0),
  fx_rate_date                    date NOT NULL,
  fx_rate_source                  text,
  factory_invoice_thb             numeric(18,2)
                                  GENERATED ALWAYS AS (
                                    round(invoice_amount * fx_rate_to_thb, 2)
                                  ) STORED,

  -- Sawadee sourcing fee (THB)
  -- percentage: rate is applied to factory_invoice_thb
  -- fixed:     sawadee_fee_amount_thb is entered directly, rate is NULL
  sawadee_fee_method              fee_method NOT NULL DEFAULT 'percentage',
  sawadee_fee_rate                numeric(9,6)
                                  CHECK (
                                    sawadee_fee_rate IS NULL
                                    OR (sawadee_fee_rate > 0 AND sawadee_fee_rate < 1)
                                  ),
  sawadee_fee_amount_thb          numeric(18,2) NOT NULL
                                  CHECK (sawadee_fee_amount_thb >= 0),
  sawadee_fee_in_duty_basis       boolean NOT NULL DEFAULT false,
  sawadee_fee_note                text,

  -- International freight and insurance (CIF components)
  freight_amount                  numeric(18,2) NOT NULL DEFAULT 0
                                  CHECK (freight_amount >= 0),
  freight_currency                char(3) NOT NULL DEFAULT 'THB'
                                  CHECK (freight_currency ~ '^[A-Z]{3}$'),
  freight_fx_rate_to_thb          numeric(18,8) NOT NULL DEFAULT 1
                                  CHECK (freight_fx_rate_to_thb > 0),
  freight_thb                     numeric(18,2)
                                  GENERATED ALWAYS AS (
                                    round(freight_amount * freight_fx_rate_to_thb, 2)
                                  ) STORED,
  insurance_amount                numeric(18,2) NOT NULL DEFAULT 0
                                  CHECK (insurance_amount >= 0),
  insurance_currency              char(3) NOT NULL DEFAULT 'THB'
                                  CHECK (insurance_currency ~ '^[A-Z]{3}$'),
  insurance_fx_rate_to_thb        numeric(18,8) NOT NULL DEFAULT 1
                                  CHECK (insurance_fx_rate_to_thb > 0),
  insurance_thb                   numeric(18,2)
                                  GENERATED ALWAYS AS (
                                    round(insurance_amount * insurance_fx_rate_to_thb, 2)
                                  ) STORED,

  -- Customs duty
  hs_code                         text,
  origin_country                  char(2) NOT NULL DEFAULT 'CN'
                                  CHECK (origin_country ~ '^[A-Z]{2}$'),
  duty_basis_method               duty_basis_kind NOT NULL DEFAULT 'cif',
  duty_basis_thb                  numeric(18,2) NOT NULL CHECK (duty_basis_thb >= 0),
  duty_rate                       numeric(9,6) NOT NULL DEFAULT 0
                                  CHECK (duty_rate >= 0 AND duty_rate <= 1),
  duty_amount_thb                 numeric(18,2)
                                  GENERATED ALWAYS AS (
                                    round(duty_basis_thb * duty_rate, 2)
                                  ) STORED,
  duty_basis_note                 text,

  -- Thai VAT: 7% of (duty basis + duty + excise)
  excise_amount_thb               numeric(18,2) NOT NULL DEFAULT 0
                                  CHECK (excise_amount_thb >= 0),
  vat_rate                        numeric(9,6) NOT NULL DEFAULT 0.07
                                  CHECK (vat_rate IN (0, 0.07)),
  vat_amount_thb                  numeric(18,2)
                                  GENERATED ALWAYS AS (
                                    round(
                                      (
                                        duty_basis_thb
                                        + round(duty_basis_thb * duty_rate, 2)
                                        + excise_amount_thb
                                      ) * vat_rate,
                                      2
                                    )
                                  ) STORED,

  -- Optional separately billed costs (brokerage, inland delivery, etc.)
  other_charges_thb               numeric(18,2) NOT NULL DEFAULT 0
                                  CHECK (other_charges_thb >= 0),
  other_charges_note              text,

  landed_cost_thb                 numeric(18,2)
                                  GENERATED ALWAYS AS (
                                    round(
                                      round(invoice_amount * fx_rate_to_thb, 2)
                                      + sawadee_fee_amount_thb
                                      + round(freight_amount * freight_fx_rate_to_thb, 2)
                                      + round(insurance_amount * insurance_fx_rate_to_thb, 2)
                                      + round(duty_basis_thb * duty_rate, 2)
                                      + round(
                                          (
                                            duty_basis_thb
                                            + round(duty_basis_thb * duty_rate, 2)
                                            + excise_amount_thb
                                          ) * vat_rate,
                                          2
                                        )
                                      + other_charges_thb,
                                      2
                                    )
                                  ) STORED,

  shipped_on                      date,
  arrived_on                      date,
  notes                           text,
  created_at                      timestamptz NOT NULL DEFAULT now(),
  updated_at                      timestamptz NOT NULL DEFAULT now(),

  -- A percentage fee must equal the stated rate applied to the goods value.
  CONSTRAINT orders_sawadee_fee_math CHECK (
    (
      sawadee_fee_method = 'fixed'
      AND sawadee_fee_rate IS NULL
    )
    OR
    (
      sawadee_fee_method = 'percentage'
      AND sawadee_fee_rate IS NOT NULL
      AND sawadee_fee_amount_thb = round(
        round(invoice_amount * fx_rate_to_thb, 2) * sawadee_fee_rate,
        2
      )
    )
  ),

  -- When CIF is selected, the stored duty basis must equal the transparent
  -- CIF build-up.  An assessed value is recorded with method = 'customs_assessed'.
  CONSTRAINT orders_cif_basis_matches CHECK (
    duty_basis_method <> 'cif'
    OR duty_basis_thb = round(
      round(invoice_amount * fx_rate_to_thb, 2)
      + round(freight_amount * freight_fx_rate_to_thb, 2)
      + round(insurance_amount * insurance_fx_rate_to_thb, 2)
      + CASE WHEN sawadee_fee_in_duty_basis THEN sawadee_fee_amount_thb ELSE 0 END,
      2
    )
  ),

  CONSTRAINT orders_ship_dates
    CHECK (arrived_on IS NULL OR shipped_on IS NULL OR arrived_on >= shipped_on)
);

CREATE INDEX orders_status_idx ON orders (status);
CREATE INDEX orders_hs_code_idx ON orders (hs_code);

COMMENT ON TABLE orders IS
  'One factory invoice/order per engagement, with a computed landed-cost snapshot.';
COMMENT ON COLUMN orders.invoice_amount IS
  'Goods value only, in invoice_currency; exclude separately recorded freight and insurance.';
COMMENT ON COLUMN orders.fx_rate_to_thb IS
  'THB per 1 unit of invoice_currency at fx_rate_date.';
COMMENT ON COLUMN orders.duty_basis_thb IS
  'Customs value in THB (normally CIF). It is the base for duty and VAT, not a separate addend.';
COMMENT ON COLUMN orders.sawadee_fee_in_duty_basis IS
  'True only when the customs treatment includes the Sawadee fee in the customs value. Buying commissions are commonly excluded; confirm with the broker.';
COMMENT ON COLUMN orders.vat_rate IS
  'Thai import VAT is 7%; 0 is allowed for zero-rated/exempt cases.';
COMMENT ON COLUMN orders.landed_cost_thb IS
  'Generated: goods + Sawadee fee + freight + insurance + duty + VAT + other charges.';

-- ---------------------------------------------------------------------------
-- Inspection (1:1 with engagement)
-- ---------------------------------------------------------------------------
CREATE TABLE inspections (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id       uuid NOT NULL UNIQUE
                      REFERENCES engagements (id) ON DELETE CASCADE,
  inspection_type     inspection_kind NOT NULL,
  scheduled_on        date NOT NULL,
  completed_on        date,
  result              inspection_result NOT NULL DEFAULT 'pending',
  inspector_name      text,
  inspection_company  text,
  report_no           text,
  report_file_url     text,
  sample_size         integer CHECK (sample_size IS NULL OR sample_size > 0),
  aql                 numeric(6,3) CHECK (aql IS NULL OR aql > 0),
  critical_defects    integer NOT NULL DEFAULT 0 CHECK (critical_defects >= 0),
  major_defects       integer NOT NULL DEFAULT 0 CHECK (major_defects >= 0),
  minor_defects       integer NOT NULL DEFAULT 0 CHECK (minor_defects >= 0),
  notes               text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT inspections_completed_result CHECK (
    (result = 'pending' AND completed_on IS NULL)
    OR (result <> 'pending' AND completed_on IS NOT NULL)
  ),
  CONSTRAINT inspections_completed_after_scheduled
    CHECK (completed_on IS NULL OR completed_on >= scheduled_on)
);

COMMENT ON TABLE inspections IS
  'Single inspection record per engagement. Reinspections need a separate child table.';

-- ---------------------------------------------------------------------------
-- No-rebate declaration (1:1 with engagement, factory-specific)
--
-- no_rebate_yn = 'Y': a signed declaration is on file stating that no rebate,
--                     kickback, or undisclosed commission was offered or paid.
-- no_rebate_yn = 'N': the declaration was not obtained or was refused.
-- Evidence is required in both cases so the audit trail is complete.
-- ---------------------------------------------------------------------------
CREATE TABLE declarations (
  id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  engagement_id               uuid NOT NULL UNIQUE,
  factory_id                  uuid NOT NULL,
  declaration_no              text UNIQUE,
  no_rebate_yn                char(1) NOT NULL CHECK (no_rebate_yn IN ('Y', 'N')),
  declared_on                 date NOT NULL,
  evidence_file_url           text NOT NULL CHECK (btrim(evidence_file_url) <> ''),
  evidence_sha256             char(64)
                              CHECK (
                                evidence_sha256 IS NULL
                                OR evidence_sha256 ~* '^[0-9a-f]{64}$'
                              ),
  evidence_uploaded_at        timestamptz NOT NULL DEFAULT now(),
  signatory_name              text,
  signatory_title             text,
  factory_representative_name text,
  received_by                 text,
  notes                       text,
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT declarations_engagement_factory_fk
    FOREIGN KEY (engagement_id, factory_id)
    REFERENCES engagements (id, factory_id)
    ON DELETE RESTRICT
);

CREATE INDEX declarations_no_rebate_idx ON declarations (no_rebate_yn);
CREATE INDEX declarations_declared_on_idx ON declarations (declared_on);

COMMENT ON TABLE declarations IS
  'Signed no-rebate declaration and evidence for the engagement factory.';
COMMENT ON COLUMN declarations.no_rebate_yn IS
  'Y = signed no-rebate declaration on file; N = not obtained/refused.';
COMMENT ON COLUMN declarations.declared_on IS
  'Date on the signed declaration, not the upload timestamp.';
COMMENT ON COLUMN declarations.evidence_file_url IS
  'Stable object-store key or durable URL; avoid short-lived signed URLs.';

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER factories_set_updated_at
BEFORE UPDATE ON factories
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER engagements_set_updated_at
BEFORE UPDATE ON engagements
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER negotiations_set_updated_at
BEFORE UPDATE ON negotiations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER orders_set_updated_at
BEFORE UPDATE ON orders
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER inspections_set_updated_at
BEFORE UPDATE ON inspections
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER declarations_set_updated_at
BEFORE UPDATE ON declarations
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- Reporting view: one row per engagement, with transparent cost components
-- and declaration status.  Order fields are NULL until an order exists.
-- ---------------------------------------------------------------------------
CREATE VIEW v_engagement_landed_cost AS
SELECT
  e.id                                AS engagement_id,
  e.engagement_no,
  e.title,
  e.client_name,
  e.status                            AS engagement_status,
  f.id                                AS factory_id,
  f.legal_name_en                     AS factory_name,

  o.id                                AS order_id,
  o.order_no,
  o.status                            AS order_status,
  o.incoterm,
  o.invoice_currency,
  o.invoice_amount,
  o.fx_rate_to_thb,
  o.factory_invoice_thb,
  o.sawadee_fee_method,
  o.sawadee_fee_rate,
  o.sawadee_fee_amount_thb,
  o.sawadee_fee_in_duty_basis,
  o.freight_amount,
  o.freight_currency,
  o.freight_thb,
  o.insurance_amount,
  o.insurance_currency,
  o.insurance_thb,
  o.duty_basis_method,
  o.duty_basis_thb,
  o.duty_rate,
  o.duty_amount_thb,
  o.excise_amount_thb,
  o.vat_rate,
  o.vat_amount_thb,
  o.other_charges_thb,
  o.landed_cost_thb,

  round(
    o.factory_invoice_thb
    + o.freight_thb
    + o.insurance_thb
    + CASE WHEN o.sawadee_fee_in_duty_basis THEN o.sawadee_fee_amount_thb ELSE 0 END,
    2
  )                                   AS computed_cif_basis_thb,

  round(
    o.duty_basis_thb
    - (
        o.factory_invoice_thb
        + o.freight_thb
        + o.insurance_thb
        + CASE WHEN o.sawadee_fee_in_duty_basis THEN o.sawadee_fee_amount_thb ELSE 0 END
      ),
    2
  )                                   AS duty_basis_variance_thb,

  d.no_rebate_yn,
  d.declared_on,
  d.evidence_file_url
FROM engagements e
JOIN factories f
  ON f.id = e.factory_id
LEFT JOIN orders o
  ON o.engagement_id = e.id
LEFT JOIN declarations d
  ON d.engagement_id = e.id;

COMMENT ON VIEW v_engagement_landed_cost IS
  'Read model for landed cost and no-rebate status; duty_basis_variance_thb is non-zero when customs assessed a different value.';
