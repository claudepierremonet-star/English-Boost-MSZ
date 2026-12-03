export type DocumentFamilyId = 'pdf' | 'word' | 'excel' | 'slides' | 'data-text';

export interface SupportedDocumentFormat {
  extension: string;
  mimeType: string;
  aliasMimeTypes: string[];
  family: DocumentFamilyId;
  familyLabelFr: string;
  label: string;
  icon: string;
  accentHex: string;
}

export const DOCUMENT_INLINE_LIMIT_BYTES = 8 * 1024 * 1024; // <= 8 MB via inlineData
export const DOCUMENT_MAX_FILE_BYTES = 20 * 1024 * 1024; // <= 20 MB total (Files API > 8 MB)

export const DOCUMENT_FAMILIES: Array<{
  id: DocumentFamilyId;
  labelFr: string;
  icon: string;
  accentHex: string;
  extensionsLabel: string;
}> = [
  {
    id: 'pdf',
    labelFr: 'Documents PDF',
    icon: 'picture_as_pdf',
    accentHex: '#f87171',
    extensionsLabel: '.PDF'
  },
  {
    id: 'word',
    labelFr: 'Word & Traitement de texte',
    icon: 'description',
    accentHex: '#60a5fa',
    extensionsLabel: '.DOCX · .DOC · .ODT · .RTF'
  },
  {
    id: 'excel',
    labelFr: 'Excel & Tableurs',
    icon: 'table_view',
    accentHex: '#34d399',
    extensionsLabel: '.XLSX · .XLS · .ODS · .CSV'
  },
  {
    id: 'slides',
    labelFr: 'PowerPoint & Slides',
    icon: 'slideshow',
    accentHex: '#fbbf24',
    extensionsLabel: '.PPTX · .PPT · .ODP'
  },
  {
    id: 'data-text',
    labelFr: 'Texte, Markdown & Données',
    icon: 'data_object',
    accentHex: '#c084fc',
    extensionsLabel: '.TXT · .MD · .JSON · .XML · .HTML'
  }
];

export const SUPPORTED_DOCUMENT_FORMATS: SupportedDocumentFormat[] = [
  // PDF
  {
    extension: '.pdf',
    mimeType: 'application/pdf',
    aliasMimeTypes: ['application/x-pdf'],
    family: 'pdf',
    familyLabelFr: 'PDF',
    label: 'PDF',
    icon: 'picture_as_pdf',
    accentHex: '#f87171'
  },
  // Word & Text Documents
  {
    extension: '.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    aliasMimeTypes: [],
    family: 'word',
    familyLabelFr: 'Word',
    label: 'Word (.docx)',
    icon: 'description',
    accentHex: '#60a5fa'
  },
  {
    extension: '.doc',
    mimeType: 'application/msword',
    aliasMimeTypes: ['application/vnd.ms-word'],
    family: 'word',
    familyLabelFr: 'Word',
    label: 'Word (.doc)',
    icon: 'description',
    accentHex: '#60a5fa'
  },
  {
    extension: '.odt',
    mimeType: 'application/vnd.oasis.opendocument.text',
    aliasMimeTypes: [],
    family: 'word',
    familyLabelFr: 'Word / OpenDocument',
    label: 'OpenDocument Text (.odt)',
    icon: 'description',
    accentHex: '#60a5fa'
  },
  {
    extension: '.rtf',
    mimeType: 'application/rtf',
    aliasMimeTypes: ['text/rtf'],
    family: 'word',
    familyLabelFr: 'Rich Text',
    label: 'Rich Text (.rtf)',
    icon: 'article',
    accentHex: '#60a5fa'
  },
  // Excel & Spreadsheets
  {
    extension: '.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    aliasMimeTypes: [],
    family: 'excel',
    familyLabelFr: 'Excel',
    label: 'Excel (.xlsx)',
    icon: 'table_view',
    accentHex: '#34d399'
  },
  {
    extension: '.xls',
    mimeType: 'application/vnd.ms-excel',
    aliasMimeTypes: [],
    family: 'excel',
    familyLabelFr: 'Excel',
    label: 'Excel (.xls)',
    icon: 'table_view',
    accentHex: '#34d399'
  },
  {
    extension: '.ods',
    mimeType: 'application/vnd.oasis.opendocument.spreadsheet',
    aliasMimeTypes: [],
    family: 'excel',
    familyLabelFr: 'Tableur ODS',
    label: 'OpenDocument Calc (.ods)',
    icon: 'table_view',
    accentHex: '#34d399'
  },
  {
    extension: '.csv',
    mimeType: 'text/csv',
    aliasMimeTypes: ['application/csv', 'text/comma-separated-values'],
    family: 'excel',
    familyLabelFr: 'Données CSV',
    label: 'CSV (.csv)',
    icon: 'table_chart',
    accentHex: '#34d399'
  },
  // Slides / Presentations
  {
    extension: '.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    aliasMimeTypes: [],
    family: 'slides',
    familyLabelFr: 'Slides',
    label: 'PowerPoint (.pptx)',
    icon: 'slideshow',
    accentHex: '#fbbf24'
  },
  {
    extension: '.ppt',
    mimeType: 'application/vnd.ms-powerpoint',
    aliasMimeTypes: [],
    family: 'slides',
    familyLabelFr: 'Slides',
    label: 'PowerPoint (.ppt)',
    icon: 'slideshow',
    accentHex: '#fbbf24'
  },
  {
    extension: '.odp',
    mimeType: 'application/vnd.oasis.opendocument.presentation',
    aliasMimeTypes: [],
    family: 'slides',
    familyLabelFr: 'Slides ODP',
    label: 'OpenDocument Impress (.odp)',
    icon: 'slideshow',
    accentHex: '#fbbf24'
  },
  // Plain Text, Markdown, JSON, XML, HTML
  {
    extension: '.txt',
    mimeType: 'text/plain',
    aliasMimeTypes: [],
    family: 'data-text',
    familyLabelFr: 'Texte',
    label: 'Texte (.txt)',
    icon: 'notes',
    accentHex: '#c084fc'
  },
  {
    extension: '.md',
    mimeType: 'text/markdown',
    aliasMimeTypes: ['text/x-markdown'],
    family: 'data-text',
    familyLabelFr: 'Markdown',
    label: 'Markdown (.md)',
    icon: 'markdown',
    accentHex: '#c084fc'
  },
  {
    extension: '.json',
    mimeType: 'application/json',
    aliasMimeTypes: ['text/json'],
    family: 'data-text',
    familyLabelFr: 'JSON',
    label: 'JSON (.json)',
    icon: 'data_object',
    accentHex: '#c084fc'
  },
  {
    extension: '.xml',
    mimeType: 'application/xml',
    aliasMimeTypes: ['text/xml'],
    family: 'data-text',
    familyLabelFr: 'XML',
    label: 'XML (.xml)',
    icon: 'code',
    accentHex: '#c084fc'
  },
  {
    extension: '.html',
    mimeType: 'text/html',
    aliasMimeTypes: ['application/xhtml+xml'],
    family: 'data-text',
    familyLabelFr: 'HTML',
    label: 'HTML (.html)',
    icon: 'html',
    accentHex: '#c084fc'
  }
];

export const DOCUMENT_ACCEPT_ATTRIBUTE = SUPPORTED_DOCUMENT_FORMATS.map((f) => f.extension).join(',');

const FORMAT_BY_EXTENSION = new Map<string, SupportedDocumentFormat>(
  SUPPORTED_DOCUMENT_FORMATS.map((f) => [f.extension, f])
);

const FORMAT_BY_MIME = new Map<string, SupportedDocumentFormat>();
for (const fmt of SUPPORTED_DOCUMENT_FORMATS) {
  FORMAT_BY_MIME.set(fmt.mimeType.toLowerCase(), fmt);
  for (const alias of fmt.aliasMimeTypes) {
    FORMAT_BY_MIME.set(alias.toLowerCase(), fmt);
  }
}

export function sanitizeDocumentFileName(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() || 'document';
  const cleaned = base.replace(/[^\w.\-\s()\u00C0-\u024F\u4E00-\u9FFF]/g, '_').trim();
  return (cleaned || 'document').slice(0, 140);
}

export function getFileExtensionLower(fileName: string): string {
  const clean = sanitizeDocumentFileName(fileName);
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === clean.length - 1) return '';
  return clean.slice(dotIdx).toLowerCase();
}

export function resolveSupportedDocumentFormat(
  fileName: string,
  reportedMimeType?: string
): SupportedDocumentFormat | null {
  const ext = getFileExtensionLower(fileName);
  if (ext && FORMAT_BY_EXTENSION.has(ext)) {
    return FORMAT_BY_EXTENSION.get(ext) || null;
  }

  const normalizedMime = (reportedMimeType || '').split(';')[0].trim().toLowerCase();
  if (normalizedMime && normalizedMime !== 'application/octet-stream') {
    return FORMAT_BY_MIME.get(normalizedMime) || null;
  }

  return null;
}

export function formatDocumentSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 o';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function selectGeminiTransportMode(byteLength: number): 'inlineData' | 'filesApi' {
  return byteLength > DOCUMENT_INLINE_LIMIT_BYTES ? 'filesApi' : 'inlineData';
}
