import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { getPrisma } from "@/app/_lib/prisma";
import {
  calculateLandedCost,
  roundCurrency,
  VAT_RATE,
} from "@/app/_lib/landed-cost";

class BadRequestError extends Error {}

type CostInputs = {
  factoryInvoiceCny: number;
  exchangeRateCnyThb: number;
  sawadeeFeePct: number;
  freightInsuranceThb: number;
  dutyBasisThb: number;
  dutyRatePct: number;
  exciseThb: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordField(
  record: Record<string, unknown>,
  key: string,
  label: string,
): Record<string, unknown> {
  const value = record[key];

  if (!isRecord(value)) {
    throw new BadRequestError(`${label} is required.`);
  }

  return value;
}

function textField(
  record: Record<string, unknown>,
  key: string,
  label: string,
): string {
  const value = record[key];

  if (typeof value !== "string" || value.trim() === "") {
    throw new BadRequestError(`${label} is required.`);
  }

  return value.trim();
}

function numberField(
  record: Record<string, unknown>,
  key: string,
  label: string,
): number {
  const raw = record[key];
  const value =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && raw.trim() !== ""
        ? Number(raw)
        : Number.NaN;

  if (!Number.isFinite(value)) {
    throw new BadRequestError(`${label} must be a number.`);
  }

  return value;
}

function assertRange(
  value: number,
  label: string,
  min: number,
  max = Number.POSITIVE_INFINITY,
): void {
  if (value < min || value > max) {
    throw new BadRequestError(`${label} is outside the allowed range.`);
  }
}

function reference(prefix: string): string {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  const suffix = randomUUID().slice(0, 6).toUpperCase();

  return `${prefix}-${date}-${suffix}`;
}

function parsePayload(body: unknown) {
  if (!isRecord(body)) {
    throw new BadRequestError("The request body must be a JSON object.");
  }

  const form = recordField(body, "form", "form");
  const landedCost = recordField(body, "landedCost", "landedCost");
  const inputs = recordField(landedCost, "inputs", "landedCost.inputs");

  const buyerName = textField(form, "buyerName", "Buyer name");
  const productDescription = textField(
    form,
    "productDescription",
    "Product description",
  );
  const factoryName = textField(form, "factoryName", "Factory name");
  const targetQuantity = numberField(
    form,
    "targetQuantity",
    "Target quantity",
  );

  if (!Number.isInteger(targetQuantity) || targetQuantity <= 0) {
    throw new BadRequestError("Target quantity must be a positive whole number.");
  }

  const costInputs: CostInputs = {
    factoryInvoiceCny: numberField(
      inputs,
      "factoryInvoiceCny",
      "Factory invoice",
    ),
    exchangeRateCnyThb: numberField(
      inputs,
      "exchangeRateCnyThb",
      "Exchange rate",
    ),
    sawadeeFeePct: numberField(inputs, "sawadeeFeePct", "Sawadee fee"),
    freightInsuranceThb: numberField(
      inputs,
      "freightInsuranceThb",
      "Freight and insurance",
    ),
    dutyBasisThb: numberField(inputs, "dutyBasisThb", "Duty basis"),
    dutyRatePct: numberField(inputs, "dutyRatePct", "Duty rate"),
    exciseThb: numberField(inputs, "exciseThb", "Excise tax"),
  };

  assertRange(costInputs.factoryInvoiceCny, "Factory invoice", 0.01);
  assertRange(costInputs.exchangeRateCnyThb, "Exchange rate", 0.00000001);
  assertRange(costInputs.sawadeeFeePct, "Sawadee fee", 0, 99.999999);
  assertRange(costInputs.freightInsuranceThb, "Freight and insurance", 0);
  assertRange(costInputs.dutyBasisThb, "Duty basis", 0);
  assertRange(costInputs.dutyRatePct, "Duty rate", 0, 100);
  assertRange(costInputs.exciseThb, "Excise tax", 0);

  return {
    buyerName,
    productDescription,
    factoryName,
    targetQuantity,
    costInputs,
  };
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "The request body must be valid JSON." },
      { status: 400 },
    );
  }

  try {
    const {
      buyerName,
      productDescription,
      factoryName,
      targetQuantity,
      costInputs,
    } = parsePayload(body);

    const totals = calculateLandedCost({
      factoryInvoiceCny: String(costInputs.factoryInvoiceCny),
      exchangeRateCnyThb: String(costInputs.exchangeRateCnyThb),
      sawadeeFeePct: String(costInputs.sawadeeFeePct),
      freightInsuranceThb: String(costInputs.freightInsuranceThb),
      dutyBasisThb: String(costInputs.dutyBasisThb),
      dutyRatePct: String(costInputs.dutyRatePct),
      exciseThb: String(costInputs.exciseThb),
    });

    const feeMethod =
      costInputs.sawadeeFeePct > 0 ? "percentage" : "fixed";
    const feeRate =
      feeMethod === "percentage"
        ? (costInputs.sawadeeFeePct / 100).toFixed(6)
        : null;

    // The SQL check requires CIF to reconcile to goods + freight + insurance.
    // If the user supplied an assessed value, record that method explicitly.
    const computedCifBasis = roundCurrency(
      totals.goodsCostThb + totals.freightInsuranceThb,
    );
    const dutyBasisMethod =
      Math.abs(totals.dutyBasisThb - computedCifBasis) <= 0.01
        ? "cif"
        : "customs_assessed";

    const now = new Date();
    const prisma = getPrisma();

    const result = await prisma.$transaction(async (tx) => {
      let factory = await tx.factory.findFirst({
        where: {
          legalNameEn: {
            equals: factoryName,
            mode: "insensitive",
          },
        },
        orderBy: { createdAt: "asc" },
      });

      if (!factory) {
        factory = await tx.factory.create({
          data: {
            legalNameEn: factoryName,
            countryCode: "CN",
            notes: "Created from the web engagement form.",
          },
        });
      }

      const engagement = await tx.engagement.create({
        data: {
          engagementNo: reference("SWD"),
          title: productDescription,
          clientName: buyerName,
          factoryId: factory.id,
          status: "draft",
          incoterm: "FOB",
          notes: `Target quantity: ${targetQuantity} units. Submitted from the web form.`,
        },
      });

      await tx.negotiation.create({
        data: {
          engagementId: engagement.id,
          status: "draft",
          quotedCurrency: "CNY",
          quotedQuantity: targetQuantity.toFixed(3),
          incoterm: "FOB",
          notes: "Created from the web engagement form.",
        },
      });

      const order = await tx.order.create({
        data: {
          engagementId: engagement.id,
          orderNo: reference("PO"),
          orderDate: now,
          status: "draft",
          incoterm: "FOB",
          factoryInvoiceNo: reference("WEB"),
          factoryInvoiceDate: now,
          invoiceCurrency: "CNY",
          invoiceAmount: costInputs.factoryInvoiceCny.toFixed(2),
          fxRateToThb: costInputs.exchangeRateCnyThb.toFixed(8),
          fxRateDate: now,
          fxRateSource: "Web form",
          sawadeeFeeMethod: feeMethod,
          sawadeeFeeRate: feeRate,
          sawadeeFeeAmountThb: totals.sawadeeFeeThb.toFixed(2),
          sawadeeFeeInDutyBasis: false,
          sawadeeFeeNote:
            feeMethod === "percentage"
              ? `${costInputs.sawadeeFeePct}% of goods value`
              : "Fixed fee entered as zero",
          freightAmount: costInputs.freightInsuranceThb.toFixed(2),
          freightCurrency: "THB",
          freightFxRateToThb: "1.00000000",
          insuranceAmount: "0.00",
          insuranceCurrency: "THB",
          insuranceFxRateToThb: "1.00000000",
          originCountry: "CN",
          dutyBasisMethod,
          dutyBasisThb: totals.dutyBasisThb.toFixed(2),
          dutyRate: (costInputs.dutyRatePct / 100).toFixed(6),
          dutyBasisNote:
            dutyBasisMethod === "cif"
              ? "CIF basis reconciled to goods + freight + insurance."
              : "Customs-assessed basis supplied by the user.",
          vatRate: VAT_RATE.toFixed(6),
          exciseAmountThb: totals.exciseThb.toFixed(2),
          otherChargesThb: "0.00",
          notes: `Target quantity: ${targetQuantity} units.`,
        },
      });

      return { factory, engagement, order };
    });

    return NextResponse.json(
      {
        ok: true,
        engagement: {
          id: result.engagement.id,
          engagementNo: result.engagement.engagementNo,
          status: result.engagement.status,
        },
        factory: {
          id: result.factory.id,
          name: result.factory.legalNameEn,
        },
        order: {
          id: result.order.id,
          orderNo: result.order.orderNo,
        },
        totals,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof BadRequestError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    console.error("POST /api/engagements failed", error);

    return NextResponse.json(
      {
        error:
          "Unable to save the engagement. Check the database connection and try again.",
      },
      { status: 500 },
    );
  }
}
