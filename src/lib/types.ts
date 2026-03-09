export type RawRow = Record<string, any>;

export type SupportStatus =
  | "Expired"
  | "0-12 Months"
  | "12-24 Months"
  | "24+ Months"
  | "Unknown";

export type AggregatedRow = {
  productId: string;
  description: string;
  businessEntity: string;
  coverage: string;
  totalQuantity: number;
  lastDateOfSupport: string;
  supportStatus: SupportStatus;
  daysToSupportEnd: number | null;
};

export type CustomerWorkbook = {
  id: string;
  customerName: string;
  fileName: string;
  availableSheets: string[];
  ciscoReadyRows: AggregatedRow[];
  rawCiscoReadyCount: number;
  filteredChassisCount: number;
  errors: string[];
};