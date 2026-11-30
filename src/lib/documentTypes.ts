export type DocumentTypeId = 'contract' | 'amendment' | 'financing_addendum' | 'hoa_addendum';

export type DocumentType = {
  id: DocumentTypeId;
  label: string;
  implemented: boolean;
};

export const DOCUMENT_TYPES: Record<DocumentTypeId, DocumentType> = {
  contract: { id: 'contract', label: 'Purchase contract', implemented: true },
  amendment: { id: 'amendment', label: 'Amendment', implemented: true },
  financing_addendum: { id: 'financing_addendum', label: 'Financing addendum', implemented: false },
  hoa_addendum: { id: 'hoa_addendum', label: 'HOA addendum', implemented: false },
};
