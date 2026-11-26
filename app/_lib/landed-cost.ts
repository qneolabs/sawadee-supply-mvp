export const VAT_RATE = 0.07;

export type LandedCostValues = {
  factoryInvoiceCny: string;
  exchangeRateCnyThb: string;
  sawadeeFeePct: string;
  freightInsuranceThb: string;
  dutyBasisThb: string;
  dutyRatePct: string;
  exciseThb: string;
};

export const initialLandedCostValues: LandedCostValues = {
  factoryInvoiceCny: "",
  exchangeRateCnyThb: "5.0",
  sawadeeFeePct: "5",
  freightInsuranceThb: "",
  dutyBasisThb: "",
  dutyRatePct: "10",
  exciseThb: "0",
};

export type LandedCostTotals = {
  goodsCostThb: number;
  sawadeeFeeThb: number;
  freightInsuranceThb: number;
  dutyBasisThb: number;
  dutyThb: number;
  vatThb: number;
  exciseThb: number;
  totalLandedCostThb: number;
};

export function parseAmount(value: string): number {
  const parsed = Number.parseFloat(value);

  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateLandedCost(
  values: LandedCostValues,
): LandedCostTotals {
  const invoice = parseAmount(values.factoryInvoiceCny);
  const exchangeRate = parseAmount(values.exchangeRateCnyThb);
  const sawadeeFeePct = parseAmount(values.sawadeeFeePct);
  const freightInsurance = parseAmount(values.freightInsuranceThb);
  const dutyBasis = parseAmount(values.dutyBasisThb);
  const dutyRatePct = parseAmount(values.dutyRatePct);
  const excise = parseAmount(values.exciseThb);

  const goodsCostThb = roundCurrency(invoice * exchangeRate);
  const sawadeeFeeThb = roundCurrency(goodsCostThb * (sawadeeFeePct / 100));
  const dutyThb = roundCurrency(dutyBasis * (dutyRatePct / 100));
  const vatThb = roundCurrency((dutyBasis + dutyThb + excise) * VAT_RATE);

  const totalLandedCostThb = roundCurrency(
    goodsCostThb +
      sawadeeFeeThb +
      freightInsurance +
      dutyThb +
      vatThb +
      excise,
  );

  return {
    goodsCostThb,
    sawadeeFeeThb,
    freightInsuranceThb: roundCurrency(freightInsurance),
    dutyBasisThb: roundCurrency(dutyBasis),
    dutyThb,
    vatThb,
    exciseThb: roundCurrency(excise),
    totalLandedCostThb,
  };
}

const thbFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "THB",
  currencyDisplay: "narrowSymbol",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatThb(value: number): string {
  return thbFormatter.format(Number.isFinite(value) ? value : 0);
}
