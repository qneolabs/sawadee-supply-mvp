"use client";

import {
  calculateLandedCost,
  formatThb,
  type LandedCostValues,
} from "@/app/_lib/landed-cost";

type LandedCostCalculatorProps = {
  values: LandedCostValues;
  onChange: (field: keyof LandedCostValues, value: string) => void;
};

type CostFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  prefix?: string;
  suffix?: string;
  hint?: string;
  step?: string;
  placeholder?: string;
};

function CostField({
  id,
  label,
  value,
  onChange,
  prefix,
  suffix,
  hint,
  step = "0.01",
  placeholder = "0.00",
}: CostFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;

  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="field-shell">
        {prefix ? (
          <span className="field-affix" aria-hidden="true">
            {prefix}
          </span>
        ) : null}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min="0"
          step={step}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          aria-describedby={hintId}
          className="field-control field-control--numeric"
        />
        {suffix ? (
          <span className="field-suffix" aria-hidden="true">
            {suffix}
          </span>
        ) : null}
      </div>
      {hint ? (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function CostRow({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="flex items-baseline gap-2 text-sm text-sage">
        {label}
        {note ? (
          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-sage/45">
            {note}
          </span>
        ) : null}
      </dt>
      <dd className="font-mono text-sm tabular-nums text-bone">{value}</dd>
    </div>
  );
}

export default function LandedCostCalculator({
  values,
  onChange,
}: LandedCostCalculatorProps) {
  const totals = calculateLandedCost(values);

  const composition = [
    { label: "Goods", value: totals.goodsCostThb, color: "bg-lichen" },
    { label: "Sawadee fee", value: totals.sawadeeFeeThb, color: "bg-ember" },
    {
      label: "Freight",
      value: totals.freightInsuranceThb,
      color: "bg-[#7fa7ff]",
    },
    { label: "Duty", value: totals.dutyThb, color: "bg-[#f2a8ff]" },
    { label: "VAT", value: totals.vatThb, color: "bg-[#ff8b7a]" },
    { label: "Excise", value: totals.exciseThb, color: "bg-sage" },
  ].filter((item) => item.value > 0);

  return (
    <section className="panel panel--calculator animate-rise">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="section-index section-index--ember">02</span>
          <div>
            <h2 className="font-display text-2xl leading-none tracking-[-0.035em] text-bone">
              Landed cost
            </h2>
            <p className="mt-1.5 text-xs text-sage">
              What the buyer actually pays.
            </p>
          </div>
        </div>
        <span className="live-chip">
          <span className="live-dot" aria-hidden="true" />
          Live
        </span>
      </div>

      <div className="mt-6">
        <div className="flex items-center gap-2">
          <span className="field-group-mark">A</span>
          <p className="field-group-title">Invoice &amp; fee</p>
          <span className="h-px flex-1 bg-line/70" />
        </div>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <CostField
            id="factory-invoice"
            label="Factory invoice"
            value={values.factoryInvoiceCny}
            onChange={(value) => onChange("factoryInvoiceCny", value)}
            prefix="¥"
            hint="Goods value in CNY"
          />
          <CostField
            id="exchange-rate"
            label="Exchange rate"
            value={values.exchangeRateCnyThb}
            onChange={(value) => onChange("exchangeRateCnyThb", value)}
            suffix="THB"
            hint="THB per 1 CNY"
            step="0.0001"
            placeholder="5.0"
          />
          <CostField
            id="sawadee-fee"
            label="Sawadee fee"
            value={values.sawadeeFeePct}
            onChange={(value) => onChange("sawadeeFeePct", value)}
            suffix="%"
            hint="Percent of goods cost"
            step="0.1"
            placeholder="5"
          />
        </div>
      </div>

      <div className="mt-5">
        <div className="flex items-center gap-2">
          <span className="field-group-mark">B</span>
          <p className="field-group-title">Import charges</p>
          <span className="h-px flex-1 bg-line/70" />
        </div>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <CostField
            id="freight-insurance"
            label="Freight &amp; insurance"
            value={values.freightInsuranceThb}
            onChange={(value) => onChange("freightInsuranceThb", value)}
            prefix="฿"
            hint="THB"
          />
          <CostField
            id="duty-basis"
            label="Duty basis"
            value={values.dutyBasisThb}
            onChange={(value) => onChange("dutyBasisThb", value)}
            prefix="฿"
            hint="Customs value in THB"
          />
          <CostField
            id="duty-rate"
            label="Duty rate"
            value={values.dutyRatePct}
            onChange={(value) => onChange("dutyRatePct", value)}
            suffix="%"
            hint="Percent of duty basis"
            step="0.1"
            placeholder="10"
          />
          <CostField
            id="excise-tax"
            label="Excise tax"
            value={values.exciseThb}
            onChange={(value) => onChange("exciseThb", value)}
            prefix="฿"
            hint="THB, usually 0"
          />
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-[1.25rem] bg-lichen p-5 text-void shadow-[0_0_55px_-18px_rgba(214,255,95,0.55)]">
        <div className="flex items-start justify-between gap-3">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-void/55">
            Total landed cost
          </p>
          <span className="rounded-full border border-void/20 px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.16em] text-void/60">
            THB
          </span>
        </div>
        <p
          className="mt-2 font-display text-[2.55rem] font-semibold leading-none tracking-[-0.06em] tabular-nums sm:text-5xl"
          aria-live="polite"
        >
          {formatThb(totals.totalLandedCostThb)}
        </p>
        <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-void/50">
          Updates as you type
        </p>
      </div>

      <div
        className="mt-4 flex h-1.5 gap-px overflow-hidden rounded-full bg-line"
        aria-hidden="true"
      >
        {composition.map((item) => (
          <span
            key={item.label}
            className={item.color}
            style={{
              width: `${(item.value / totals.totalLandedCostThb) * 100}%`,
            }}
          />
        ))}
      </div>

      <dl className="mt-4 divide-y divide-line/60">
        <CostRow label="Goods cost" value={formatThb(totals.goodsCostThb)} />
        <CostRow
          label="Sawadee fee"
          value={formatThb(totals.sawadeeFeeThb)}
        />
        <CostRow
          label="Freight & insurance"
          value={formatThb(totals.freightInsuranceThb)}
        />
        <CostRow label="Duty" value={formatThb(totals.dutyThb)} />
        <CostRow label="VAT (7%)" value={formatThb(totals.vatThb)} />
        <CostRow label="Excise tax" value={formatThb(totals.exciseThb)} />
      </dl>

      <div className="mt-2 flex items-baseline justify-between gap-4 border-t border-dashed border-line pt-3">
        <div className="flex items-baseline gap-2 text-xs text-sage/70">
          <span>Duty basis</span>
          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-ember/70">
            base only
          </span>
        </div>
        <span className="font-mono text-xs tabular-nums text-sage">
          {formatThb(totals.dutyBasisThb)}
        </span>
      </div>

      <p className="mt-4 flex gap-2 text-[11px] leading-5 text-sage/55">
        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-ember" />
        <span>
          Duty basis is the customs value. It drives duty and VAT, but it is not
          added to the total a second time.
        </span>
      </p>
    </section>
  );
}
