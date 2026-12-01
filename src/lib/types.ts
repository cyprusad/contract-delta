export type Citation = {
  clause: string;
  quote: string;
  verified: boolean;
  source?: import('./documents/types').SourceRef;
};

export type Confidence = 'high' | 'medium' | 'low';
export type Status = 'specified' | 'not_specified' | 'unclear';

export type Cited<T> = {
  value: T | null;
  raw: string | null;
  status: Status;
  confidence: Confidence;
  citations: Citation[];
  reading?: 'both_agree' | 'disagree' | 'form_only' | 'text_only';
};

export type DateTerm =
  | { kind: 'absolute'; iso: string }
  | {
      kind: 'relative';
      days: number;
      dayType: 'calendar' | 'business';
      direction: 'after' | 'before';
      anchor: 'effective_date' | 'closing_date' | 'other';
      anchorText?: string;
    };

export type DealTerms = {
  effectiveDate: Cited<string>;
  closingDate: Cited<DateTerm>;
  possession: Cited<'at_closing' | 'temporary_lease' | 'other'>;
  salesPriceCents: Cited<number>;
  cashPortionCents: Cited<number>;
  financedPortionCents: Cited<number>;
  earnestMoneyCents: Cited<number>;
  optionFeeCents: Cited<number>;
  sellerConcessionsCents: Cited<number>;
  optionPeriod: Cited<DateTerm>;
  financingType: Cited<'cash' | 'conventional' | 'fha' | 'va' | 'other'>;
  financingApprovalDeadline: Cited<DateTerm>;
  repairCapCents: Cited<number>;
  titlePolicyPaidBy: Cited<'buyer' | 'seller' | 'split' | 'other'>;
  surveyPaidBy: Cited<'buyer' | 'seller' | 'split' | 'other'>;
  hasHoa: Cited<boolean>;
  specialProvisions: Cited<string[]>;
};

export type TermDiff = {
  fieldPath: keyof DealTerms;
  changeType: 'modified' | 'added' | 'removed';
  before: unknown;
  after: unknown;
  citations: Citation[];
  confidence: Confidence;
};

export type Finding = {
  id: string;
  severity: 'critical' | 'review' | 'info';
  source: 'rule' | 'model';
  title: string;
  plainLanguage: string;
  affectedParties: ('buyer' | 'seller' | 'lender' | 'title_company')[];
  relatedFields: (keyof DealTerms)[];
  citations: Citation[];
  suggestedAction?: string;
};

export type Unmapped = {
  description: string;
  citation: Citation;
  amendmentIndex: number;
};

export type AnalysisResult = {
  scenarioId: string;
  versions: { label: string; terms: DealTerms }[];
  diffs: { fromIndex: number; toIndex: number; items: TermDiff[] }[];
  findings: Finding[];
  unmapped: Unmapped[];
  timeline: {
    versionIndex: number;
    events: { key: string; label: string; iso: string | null; reason?: string }[];
  }[];
  sources?: Array<{
    documentId: string;
    filename: string;
    formId: string | null;
    formVersion: string | null;
    pages: Array<{ page: number; status: 'parsed' | 'needs_ocr' | 'unsupported'; imageUrl: string }>;
  }>;
  coverage?: { analyzedFields: number; totalFields: number; pagesParsed: number; pagesNeedReview: number };
  warnings: string[];
  meta: {
    modelExtract: string;
    modelExplain: string;
    tokens: number;
    costUsd?: number;
    ms: number;
    promptVersion: string;
  };
};
