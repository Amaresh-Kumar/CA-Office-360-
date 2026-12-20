import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileUp, Send, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  Input,
  Panel,
  SectionHeader,
  SegmentedTabs,
  StatusText,
} from '@/components/ui/primitives';
import { apiFetch, formatINR } from '@/lib/utils';

interface ChatMsg {
  role: 'user' | 'assistant';
  text: string;
}

interface ExtractedInvoice {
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

interface AnomalyResult {
  summary: string;
  findings: Array<{
    severity: 'High' | 'Medium' | 'Low';
    category: string;
    reference: string;
    title: string;
    explanation: string;
    recommendedAction: string;
  }>;
}

export function AiAssistantModule({ companyId }: { companyId: string }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'assistant' | 'ocr' | 'anomalies'>('assistant');

  // Chat state
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      text: 'Ask me about your active client’s Trial Balance, GST liability, ITC mismatches, TDS dues, Section 40A(3) cash checks, or Income Tax regime comparisons.',
    },
  ]);

  // OCR state
  const [ocrResult, setOcrResult] = useState<ExtractedInvoice | null>(null);
  const [ocrFileName, setOcrFileName] = useState('');

  // Anomaly state
  const [anomalies, setAnomalies] = useState<AnomalyResult | null>(null);

  const chatMut = useMutation({
    mutationFn: (q: string) =>
      apiFetch<{ answer: string }>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ question: q, history: messages }),
      }),
    onSuccess: (res) => {
      setMessages((prev) => [...prev, { role: 'assistant', text: res.answer }]);
    },
    onError: (err: Error) => {
      toast.error(err.message);
      setMessages((prev) => [...prev, { role: 'assistant', text: `Error: ${err.message}` }]);
    },
  });

  const ocrMut = useMutation({
    mutationFn: (payload: { base64Data: string; mimeType: string; fileName: string }) =>
      apiFetch<{ extracted: ExtractedInvoice }>('/api/ai/ocr', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setOcrResult(res.extracted);
      toast.success('Invoice extracted via AI OCR.');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const anomalyMut = useMutation({
    mutationFn: () => apiFetch<AnomalyResult>('/api/ai/anomalies', { method: 'POST' }),
    onSuccess: (res) => {
      setAnomalies(res);
      toast.success(`Audit scan completed (${res.findings.length} finding(s)).`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createGstFromOcrMut = useMutation({
    mutationFn: () => {
      if (!ocrResult) throw new Error('No OCR data');
      return apiFetch('/api/gst/transactions', {
        method: 'POST',
        body: JSON.stringify({
          direction: 'Inward',
          invoiceNo: ocrResult.invoiceNumber || 'OCR-INV-01',
          invoiceDate: /^\d{4}-\d{2}-\d{2}$/.test(ocrResult.invoiceDate) ? ocrResult.invoiceDate : '2026-12-20',
          partyName: ocrResult.vendorName || 'Extracted Vendor',
          partyGstin: ocrResult.vendorGstin || 'URP',
          placeOfSupplyCode: ocrResult.placeOfSupplyCode?.length === 2 ? ocrResult.placeOfSupplyCode : '27',
          hsnSac: ocrResult.hsnSac || '9982',
          taxableValue: Math.max(1, ocrResult.taxableValue || ocrResult.totalAmount || 1),
          gstRate: [0, 5, 12, 18, 28].includes(ocrResult.gstRate) ? ocrResult.gstRate : 18,
          itcEligible: true,
        }),
      });
    },
    onSuccess: () => {
      toast.success('Saved extracted invoice to GST Inward Register.');
      qc.invalidateQueries({ queryKey: ['gst', companyId] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q || chatMut.isPending) return;
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    setQuestion('');
    chatMut.mutate(q);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      toast.error('Please upload a PNG, JPEG, WebP, or PDF file.');
      return;
    }
    setOcrFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64Data = result.includes(',') ? result.split(',')[1] : result;
      ocrMut.mutate({ base64Data, mimeType: file.type, fileName: file.name });
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="AI Accounting Assistant, OCR & Anomaly Detection"
        description="Server-side Gemini analysis grounded in your active company’s live ledger, GST, TDS, and compliance data."
      />

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'assistant', label: 'Accounting Assistant' },
          { id: 'ocr', label: 'Invoice & Receipt OCR' },
          { id: 'anomalies', label: 'Anomaly & Risk Scanner' },
        ]}
      />

      {tab === 'assistant' && (
        <Panel className="flex flex-col h-[520px] overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[82%] rounded-lg px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#0f2744] text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {chatMut.isPending && (
              <div className="text-xs text-slate-500 animate-pulse">Analyzing live books and statutory rules...</div>
            )}
          </div>
          <form onSubmit={handleSend} className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g., Summarize pending GST liabilities, ITC risks, and Sec 40A(3) issues..."
            />
            <Button type="submit" disabled={!question.trim() || chatMut.isPending}>
              <Send className="w-4 h-4" /> Ask
            </Button>
          </form>
        </Panel>
      )}

      {tab === 'ocr' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Panel className="p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Upload GST Tax Invoice or Receipt</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Supports PNG, JPEG, WebP, or PDF documents. Extracts vendor GSTIN, HSN/SAC, taxable value, CGST/SGST/IGST split, and ledger code.
            </p>
            <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-lg p-10 text-center cursor-pointer hover:border-[#1e4d8c] transition-colors">
              <FileUp className="w-6 h-6 text-slate-500" />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {ocrMut.isPending ? `Extracting ${ocrFileName}...` : 'Click to select invoice image or PDF'}
              </span>
              <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={handleFileChange} className="hidden" />
            </label>
          </Panel>

          <Panel className="p-6">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">Extracted Fields</h2>
            {!ocrResult ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Upload a document to review extracted GST invoice details here.</p>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2 font-mono">
                  <div><span className="font-sans text-slate-500 block">Vendor</span>{ocrResult.vendorName}</div>
                  <div><span className="font-sans text-slate-500 block">GSTIN</span>{ocrResult.vendorGstin}</div>
                  <div><span className="font-sans text-slate-500 block">Invoice No</span>{ocrResult.invoiceNumber}</div>
                  <div><span className="font-sans text-slate-500 block">Date</span>{ocrResult.invoiceDate}</div>
                  <div><span className="font-sans text-slate-500 block">HSN/SAC</span>{ocrResult.hsnSac}</div>
                  <div><span className="font-sans text-slate-500 block">Suggested CoA</span>{ocrResult.suggestedAccountCode}</div>
                  <div><span className="font-sans text-slate-500 block">Taxable Value</span>{formatINR(ocrResult.taxableValue)}</div>
                  <div><span className="font-sans text-slate-500 block">Total Amount</span>{formatINR(ocrResult.totalAmount)}</div>
                </div>
                <p className="text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">{ocrResult.confidenceNotes}</p>
                <Button size="sm" onClick={() => createGstFromOcrMut.mutate()} disabled={createGstFromOcrMut.isPending}>
                  Save to GST Inward Register
                </Button>
              </div>
            )}
          </Panel>
        </div>
      )}

      {tab === 'anomalies' && (
        <Panel className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Automated Statutory &amp; Risk Audit Scan</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Inspects live journals, GST/2B mismatches, Sec 40A(3) cash entries, TDS challans, and overdue receivables.
              </p>
            </div>
            <Button size="sm" onClick={() => anomalyMut.mutate()} disabled={anomalyMut.isPending}>
              <ShieldAlert className="w-4 h-4" />
              {anomalyMut.isPending ? 'Scanning Books...' : 'Run Anomaly Scan'}
            </Button>
          </div>

          {anomalies && (
            <div className="space-y-4 pt-3 border-t border-slate-200 dark:border-slate-800">
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{anomalies.summary}</p>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
                {anomalies.findings.map((f, i) => (
                  <div key={i} className="p-4 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{f.title}</span>
                      <StatusText status={`${f.severity} · ${f.category}`} />
                    </div>
                    <p className="font-mono text-[11px] text-slate-500">Ref: {f.reference}</p>
                    <p className="text-slate-600 dark:text-slate-300">{f.explanation}</p>
                    <p className="text-slate-500 dark:text-slate-400">Action: {f.recommendedAction}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
