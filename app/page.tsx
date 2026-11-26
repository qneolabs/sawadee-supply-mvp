"use client";

import {
  useMemo,
  useState,
  type ComponentProps,
  type FormEvent,
} from "react";

import LandedCostCalculator from "@/app/_components/LandedCostCalculator";
import {
  calculateLandedCost,
  formatThb,
  initialLandedCostValues,
  parseAmount,
  VAT_RATE,
  type LandedCostValues,
} from "@/app/_lib/landed-cost";

type SaveState = "idle" | "saving" | "success" | "error";

type SaveResponse = {
  ok?: boolean;
  error?: string;
  engagement?: {
    id: string;
    engagementNo: string;
    status: string;
  };
  order?: {
    id: string;
    orderNo: string;
  };
};

type TextFieldProps = {
  id: string;
  label: string;
  hint?: string;
  suffix?: string;
} & Omit<ComponentProps<"input">, "id" | "className">;

function TextField({
  id,
  label,
  hint,
  suffix,
  ...inputProps
}: TextFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;

  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="field-shell">
        <input
          id={id}
          className="field-control"
          aria-describedby={hintId}
          {...inputProps}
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

type TextAreaFieldProps = {
  id: string;
  label: string;
  hint?: string;
} & Omit<ComponentProps<"textarea">, "id" | "className">;

function TextAreaField({
  id,
  label,
  hint,
  ...textAreaProps
}: TextAreaFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;

  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="field-shell field-shell--textarea">
        <textarea
          id={id}
          className="field-control field-control--textarea"
          aria-describedby={hintId}
          {...textAreaProps}
        />
      </div>
      {hint ? (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export default function EngagementRecordPage() {
  const [buyerName, setBuyerName] = useState("");
  const [productDescription, setProductDescription] = useState("");
  const [targetQuantity, setTargetQuantity] = useState("");
  const [factoryName, setFactoryName] = useState("");
  const [costs, setCosts] = useState<LandedCostValues>({
    ...initialLandedCostValues,
  });
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const totals = useMemo(() => calculateLandedCost(costs), [costs]);
  const isSaving = saveState === "saving";

  const handleCostChange = (
    field: keyof LandedCostValues,
    value: string,
  ) => {
    setCosts((previous) => ({ ...previous, [field]: value }));
  };

  const handleFormInput = () => {
    if (saveState === "success" || saveState === "error") {
      setSaveState("idle");
      setSaveMessage(null);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const payload = {
      form: {
        buyerName: buyerName.trim(),
        productDescription: productDescription.trim(),
        targetQuantity: Math.max(0, Math.trunc(parseAmount(targetQuantity))),
        factoryName: factoryName.trim(),
      },
      landedCost: {
        currency: "THB",
        vatRate: VAT_RATE,
        inputs: {
          factoryInvoiceCny: parseAmount(costs.factoryInvoiceCny),
          exchangeRateCnyThb: parseAmount(costs.exchangeRateCnyThb),
          sawadeeFeePct: parseAmount(costs.sawadeeFeePct),
          freightInsuranceThb: parseAmount(costs.freightInsuranceThb),
          dutyBasisThb: parseAmount(costs.dutyBasisThb),
          dutyRatePct: parseAmount(costs.dutyRatePct),
          exciseThb: parseAmount(costs.exciseThb),
        },
        totals,
      },
    };

    setSaveState("saving");
    setSaveMessage(null);

    try {
      const response = await fetch("/api/engagements", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = (await response.json().catch(() => null)) as
        | SaveResponse
        | null;

      if (!response.ok) {
        throw new Error(
          result?.error ??
            "The engagement could not be saved. Check the database connection and try again.",
        );
      }

      const engagementNo = result?.engagement?.engagementNo;
      const orderNo = result?.order?.orderNo;

      setSaveState("success");
      setSaveMessage(
        engagementNo
          ? `Saved ${engagementNo}${orderNo ? ` · ${orderNo}` : ""}.`
          : "Engagement saved to PostgreSQL.",
      );
    } catch (error) {
      setSaveState("error");
      setSaveMessage(
        error instanceof Error
          ? error.message
          : "The engagement could not be saved. Please try again.",
      );
    }
  };

  return (
    <div className="relative min-h-dvh overflow-x-clip">
      <div className="atmosphere" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />

      <div className="relative mx-auto w-full max-w-6xl px-4 pb-40 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:pb-12">
        <header className="flex items-center justify-between gap-4 border-b border-line/70 pb-4">
          <div className="flex items-center gap-3">
            <div className="brand-mark" aria-hidden="true">
              S
            </div>
            <div>
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.24em] text-bone">
                Sawadee Supply
              </p>
              <p className="mt-0.5 text-[11px] text-sage/60">
                Internal field tool
              </p>
            </div>
          </div>

          <div
            className="route-chip"
            aria-label="Sourcing route: Bangkok to China"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-lichen" />
            <span>BKK</span>
            <span className="route-line" />
            <span>CN</span>
          </div>
        </header>

        <main>
          <section className="relative pt-10 sm:pt-14">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="eyebrow">Field record / 001</span>
              <span className="status-pill">
                <span className="status-dot" aria-hidden="true" />
                {saveState === "saving"
                  ? "Saving"
                  : saveState === "success"
                    ? "Saved"
                    : saveState === "error"
                      ? "Not saved"
                      : "Unsaved"}
              </span>
            </div>

            <h1 className="mt-5 max-w-3xl font-display text-[3.1rem] font-semibold leading-[0.9] tracking-[-0.06em] text-bone sm:text-7xl">
              New{" "}
              <span className="block text-lichen sm:inline">
                engagement.
              </span>
            </h1>

            <p className="mt-5 max-w-[34rem] text-[15px] leading-7 text-sage sm:text-base">
              Open-book sourcing from the factory floor to the Thai landed
              cost. Capture the brief once; every number stays visible.
            </p>

            <div className="mt-6 inline-flex -rotate-1 items-center gap-2 border border-ember/35 bg-ember/[0.06] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.18em] text-ember/90">
              <span className="h-1.5 w-1.5 bg-ember" />
              Open book / no rebates
            </div>
          </section>

          <form
            id="engagement-form"
            onSubmit={handleSubmit}
            onInput={handleFormInput}
            className="mt-8"
          >
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:gap-6">
              <section
                className="panel animate-rise"
                style={{ animationDelay: "80ms" }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="section-index">01</span>
                    <div>
                      <h2 className="font-display text-2xl leading-none tracking-[-0.035em] text-bone">
                        Sourcing brief
                      </h2>
                      <p className="mt-1.5 text-xs text-sage">
                        The non-negotiables.
                      </p>
                    </div>
                  </div>
                  <span className="tag">Required</span>
                </div>

                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="buyer-name"
                    label="Buyer name"
                    value={buyerName}
                    onChange={(event) => setBuyerName(event.target.value)}
                    placeholder="e.g. Niran Retail Co., Ltd."
                    autoComplete="organization"
                    hint="Company or buying team"
                    required
                  />
                  <TextField
                    id="factory-name"
                    label="Factory name"
                    value={factoryName}
                    onChange={(event) => setFactoryName(event.target.value)}
                    placeholder="e.g. Ningbo Harborware Co."
                    hint="Legal or trading name"
                    required
                  />

                  <div className="sm:col-span-2">
                    <TextAreaField
                      id="product-description"
                      label="Product description"
                      value={productDescription}
                      onChange={(event) =>
                        setProductDescription(event.target.value)
                      }
                      placeholder="e.g. 500 ml vacuum-sealed stainless bottles, matte finish, custom logo, 24-unit cartons."
                      hint="Material, size, finish, packaging — the details a factory prices."
                      rows={4}
                      required
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <TextField
                      id="target-quantity"
                      label="Target quantity"
                      type="number"
                      inputMode="numeric"
                      min="1"
                      step="1"
                      value={targetQuantity}
                      onChange={(event) => setTargetQuantity(event.target.value)}
                      placeholder="5000"
                      suffix="units"
                      hint="Planned order size"
                      required
                    />
                  </div>
                </div>

                <div className="mt-5 flex items-start gap-3 rounded-xl border border-line/70 bg-void/40 p-3">
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border border-line font-mono text-[10px] text-sage">
                    i
                  </span>
                  <p className="text-[11px] leading-5 text-sage/60">
                    Save sends the engagement, factory, negotiation, and landed
                    cost to PostgreSQL through <code>/api/engagements</code>.
                  </p>
                </div>
              </section>

              <div
                className="animate-rise"
                style={{ animationDelay: "160ms" }}
              >
                <LandedCostCalculator
                  values={costs}
                  onChange={handleCostChange}
                />
              </div>
            </div>

            <footer className="mt-8 flex flex-col gap-2 border-t border-line/60 pt-5 font-mono text-[9px] uppercase tracking-[0.16em] text-sage/40 sm:flex-row sm:items-center sm:justify-between">
              <p>If it&apos;s not in the database, it didn&apos;t happen.</p>
              <p>PostgreSQL-backed · Saved on submit</p>
            </footer>

            <div className="mt-6 hidden items-center justify-between gap-6 border-t border-line/60 pt-6 lg:flex">
              <div>
                <p className="font-mono text-[9px] uppercase tracking-[0.18em] text-ember">
                  Ready to record
                </p>
                <p className="mt-1 text-sm text-sage/70">
                  The full brief and cost breakdown are saved to PostgreSQL.
                </p>
              </div>
              <button
                type="submit"
                form="engagement-form"
                disabled={isSaving || saveState === "success"}
                className="save-button group min-w-[13rem]"
              >
                <span>
                  {isSaving
                    ? "Saving…"
                    : saveState === "success"
                      ? "Saved"
                      : "Save Engagement"}
                </span>
                <svg
                  viewBox="0 0 20 20"
                  fill="none"
                  aria-hidden="true"
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
                >
                  <path
                    d="M4 10h11M10.5 5.5 15 10l-4.5 4.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </div>
          </form>
        </main>
      </div>

      {saveMessage ? (
        <div
          className={`animate-toast fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md border bg-[#101b13] px-4 py-3 shadow-2xl sm:bottom-28 lg:top-6 lg:right-6 lg:bottom-auto lg:left-auto lg:mx-0 ${
            saveState === "error"
              ? "border-[#ff8b7a]/40"
              : "border-lichen/30"
          }`}
          role={saveState === "error" ? "alert" : "status"}
          aria-live="polite"
        >
          <div className="flex items-start gap-3">
            <span
              className={`grid h-6 w-6 shrink-0 place-items-center rounded-full font-mono text-xs font-bold text-void ${
                saveState === "error" ? "bg-[#ff8b7a]" : "bg-lichen"
              }`}
            >
              {saveState === "error" ? "!" : "✓"}
            </span>
            <p
              className={`text-sm ${
                saveState === "error" ? "text-[#ffb4a8]" : "text-bone"
              }`}
            >
              {saveMessage}
            </p>
          </div>
        </div>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line/80 bg-void/90 backdrop-blur-xl lg:hidden">
        <div
          className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:px-6"
          style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
        >
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[9px] uppercase tracking-[0.2em] text-sage/55">
              Live total
            </p>
            <p className="truncate font-mono text-base font-medium tabular-nums text-bone sm:text-lg">
              {formatThb(totals.totalLandedCostThb)}
            </p>
          </div>

          <button
            type="submit"
            form="engagement-form"
            disabled={isSaving || saveState === "success"}
            className="save-button group"
          >
            <span>
              {isSaving
                ? "Saving…"
                : saveState === "success"
                  ? "Saved"
                  : "Save Engagement"}
            </span>
            <svg
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
              className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
            >
              <path
                d="M4 10h11M10.5 5.5 15 10l-4.5 4.5"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
