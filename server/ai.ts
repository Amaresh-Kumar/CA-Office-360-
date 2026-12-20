import { GoogleGenAI } from '@google/genai';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function runAccountingAssistant(params: {
  question: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  tenantContext: string;
}): Promise<string> {
  const ai = getClient();
  const systemInstruction = `You are an expert Chartered Accountant and Indian financial compliance assistant embedded inside CA Office 360.
Answer precisely using Indian accounting standards (Ind AS / AS), GST law (CGST/SGST/IGST/ITC), Income Tax Act 1961 (including Sec 40A(3), 44AB, 80C/80D, New vs Old regime), TDS/TCS sections, and Indian financial year conventions (April–March).
Use INR formatting (₹) with Indian numbering (lakhs/crores) where appropriate.
Always ground answers in the live firm data provided below. If a matter requires formal statutory sign-off or portal verification, remind the user to verify with a practicing CA before filing. Never claim a return is filed unless verified.

LIVE FIRM SNAPSHOT:
${params.tenantContext}`;

  const inputBlocks = [
    ...params.history.slice(-8).map((m) =>
      m.role === 'user'
        ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.text }] }
        : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.text }] },
    ),
    { type: 'user_input' as const, content: [{ type: 'text' as const, text: params.question }] },
  ];

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: inputBlocks,
    store: false,
  });

  return interaction.output_text?.trim() || 'No response generated. Please try rephrasing your question.';
}

export interface ExtractedInvoiceData {
  vendorName: string;
  vendorGstin: string;
  invoiceNumber: string;
  invoiceDate: string;
  placeOfSupplyCode: string;
  hsnSac: string;
  taxableValue: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  suggestedAccountCode: string;
  narration: string;
  confidenceNotes: string;
}

export async function extractDocumentOcr(params: {
  base64Data: string;
  mimeType: string;
  fileName: string;
}): Promise<ExtractedInvoiceData> {
  const ai = getClient();

  const blockType = params.mimeType === 'application/pdf' ? 'document' : 'image';
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are an OCR & GST Invoice Extraction Engine for Indian Chartered Accountants. Extract invoice fields carefully as valid JSON matching the schema. If a field is unreadable or missing, return empty string or 0 and explain in confidenceNotes.',
    input: [
      {
        type: blockType,
        mime_type: params.mimeType,
        data: params.base64Data,
      },
      {
        type: 'text',
        text: `Extract structured Indian GST tax invoice / receipt fields from this uploaded file (${params.fileName}). Suggest a chart of accounts code: 5001 Salaries, 5002 Rent, 5003 Software/Utilities, 5004 Professional/Raw Material, 5005 Travel, 5006 Bank Charges.`,
      },
    ],
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          vendorName: { type: 'string' },
          vendorGstin: { type: 'string' },
          invoiceNumber: { type: 'string' },
          invoiceDate: { type: 'string' },
          placeOfSupplyCode: { type: 'string' },
          hsnSac: { type: 'string' },
          taxableValue: { type: 'number' },
          gstRate: { type: 'number' },
          cgst: { type: 'number' },
          sgst: { type: 'number' },
          igst: { type: 'number' },
          totalAmount: { type: 'number' },
          suggestedAccountCode: { type: 'string' },
          narration: { type: 'string' },
          confidenceNotes: { type: 'string' },
        },
        required: [
          'vendorName',
          'vendorGstin',
          'invoiceNumber',
          'invoiceDate',
          'placeOfSupplyCode',
          'hsnSac',
          'taxableValue',
          'gstRate',
          'cgst',
          'sgst',
          'igst',
          'totalAmount',
          'suggestedAccountCode',
          'narration',
          'confidenceNotes',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Could not extract structured fields from the document.');
  }
  return JSON.parse(text) as ExtractedInvoiceData;
}

export interface AnomalyFinding {
  severity: 'High' | 'Medium' | 'Low';
  category: string;
  reference: string;
  title: string;
  explanation: string;
  recommendedAction: string;
}

export async function runAiAnomalyAudit(tenantSummaryJson: string): Promise<{
  summary: string;
  findings: AnomalyFinding[];
}> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are a Senior Statutory & Tax Auditor reviewing an Indian company’s books. Identify real financial anomalies, GST/ITC mismatches, Sec 40A(3) cash threshold risks (>₹10,000), overdue receivables, pending TDS deposits, unreconciled bank entries, or control gaps strictly from the JSON data provided. Do NOT fabricate numbers.',
    input: `Audit this live accounting dataset and return structured anomaly findings:\n${tenantSummaryJson}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          findings: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                severity: { type: 'string', enum: ['High', 'Medium', 'Low'] },
                category: { type: 'string' },
                reference: { type: 'string' },
                title: { type: 'string' },
                explanation: { type: 'string' },
                recommendedAction: { type: 'string' },
              },
              required: ['severity', 'category', 'reference', 'title', 'explanation', 'recommendedAction'],
            },
          },
        },
        required: ['summary', 'findings'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('AI anomaly review returned an empty result.');
  }
  return JSON.parse(text) as { summary: string; findings: AnomalyFinding[] };
}
