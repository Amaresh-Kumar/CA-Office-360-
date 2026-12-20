import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Printer } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  ErrorBanner,
  Field,
  Input,
  Modal,
  Panel,
  SectionHeader,
  Select,
  StatusText,
  TableSkeleton,
} from '@/components/ui/primitives';
import { INDIAN_STATES, apiFetch, formatDateIN, formatINR } from '@/lib/utils';
import type { TenantFirm } from '@/lib/types';

interface InvoiceLine {
  description: string;
  hsnSac: string;
  quantity: number;
  rate: number;
  discountPercent: number;
  gstRate: number;
}

interface Invoice {
  id: string;
  invoiceNo: string;
  docType: string;
  clientName: string;
  clientGstin: string;
  clientAddress: string;
  placeOfSupplyCode: string;
  issueDate: string;
  dueDate: string;
  lines: InvoiceLine[];
  subtotal: number;
  discountTotal: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  status: string;
  notes?: string;
  payments: Array<{ id: string; date: string; amount: number; mode: string; reference: string }>;
}

export function BillingModule() {
  const qc = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [previewInv, setPreviewInv] = useState<Invoice | null>(null);
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);

  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState<'NEFT/RTGS' | 'UPI' | 'Cheque' | 'Cash'>('NEFT/RTGS');
  const [payRef, setPayRef] = useState('');

  const [docType, setDocType] = useState('Tax Invoice');
  const [clientName, setClientName] = useState('');
  const [clientGstin, setClientGstin] = useState('');
  const [posCode, setPosCode] = useState('27');
  const [dueDate, setDueDate] = useState('2027-01-20');
  const [desc, setDesc] = useState('Monthly Accounting & GST Compliance Retainer');
  const [hsnSac, setHsnSac] = useState('998222');
  const [rate, setRate] = useState('50000');
  const [discount, setDiscount] = useState('0');
  const [gstRate, setGstRate] = useState('18');

  const { data, isLoading, error } = useQuery({
    queryKey: ['billing'],
    queryFn: () => apiFetch<{ invoices: Invoice[]; firm: TenantFirm }>('/api/billing/invoices'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['billing'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/billing/invoices', {
        method: 'POST',
        body: JSON.stringify({
          docType,
          clientName,
          clientGstin: clientGstin || 'URP',
          clientAddress: 'India',
          placeOfSupplyCode: posCode,
          issueDate: '2026-12-20',
          dueDate,
          lines: [{ description: desc, hsnSac, quantity: 1, rate: Number(rate), discountPercent: Number(discount) || 0, gstRate: Number(gstRate) }],
        }),
      }),
    onSuccess: () => {
      toast.success('Invoice issued with GST calculation.');
      setCreateOpen(false);
      setClientName('');
      setClientGstin('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const payMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/billing/invoices/${payTarget?.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(payAmount), mode: payMode, reference: payRef }),
      }),
    onSuccess: () => {
      toast.success('Payment receipt recorded.');
      setPayTarget(null);
      setPayAmount('');
      setPayRef('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  const totalBilled = (data?.invoices ?? []).reduce((s, i) => s + i.grandTotal, 0);
  const totalCollected = (data?.invoices ?? []).reduce((s, i) => s + i.amountPaid, 0);
  const totalDue = (data?.invoices ?? []).reduce((s, i) => s + i.balanceDue, 0);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Billing & GST Invoicing"
        description="Sequential GST tax invoices, credit/debit notes, payment receipts, and printable PDF templates."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Create Invoice
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Billed</p>
          <p className="text-lg font-semibold font-mono tabular-nums mt-1">{formatINR(totalBilled)}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Collected</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">{formatINR(totalCollected)}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Outstanding Receivables</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">{formatINR(totalDue)}</p>
        </div>
      </div>

      <Panel className="overflow-hidden">
        {isLoading || !data ? (
          <TableSkeleton rows={5} cols={7} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">Invoice No</th>
                  <th className="py-2.5 px-3 font-medium">Client</th>
                  <th className="py-2.5 px-3 font-medium">Issue / Due</th>
                  <th className="py-2.5 px-3 font-medium text-right">Total (₹)</th>
                  <th className="py-2.5 px-3 font-medium text-right">Balance Due</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 text-xs">
                      <p className="font-mono font-medium text-slate-900 dark:text-slate-100">{inv.invoiceNo}</p>
                      <p className="text-[11px] text-slate-500">{inv.docType}</p>
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{inv.clientName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{inv.clientGstin}</p>
                    </td>
                    <td className="py-2.5 px-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {formatDateIN(inv.issueDate)} → {formatDateIN(inv.dueDate)}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-mono tabular-nums text-right font-medium">{formatINR(inv.grandTotal)}</td>
                    <td className="py-2.5 px-3 text-xs font-mono tabular-nums text-right">{formatINR(inv.balanceDue)}</td>
                    <td className="py-2.5 px-3"><StatusText status={inv.status} /></td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                      <Button size="sm" variant="ghost" onClick={() => setPreviewInv(inv)}>
                        <Printer className="w-3.5 h-3.5" /> PDF
                      </Button>
                      {inv.balanceDue > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPayTarget(inv);
                            setPayAmount(String(inv.balanceDue));
                          }}
                        >
                          Record Receipt
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Create Invoice Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Issue GST Invoice" maxWidth="max-w-lg">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Document Type">
              <Select value={docType} onChange={(e) => setDocType(e.target.value)}>
                <option value="Tax Invoice">Tax Invoice</option>
                <option value="Credit Note">Credit Note</option>
                <option value="Debit Note">Debit Note</option>
                <option value="Purchase Bill">Purchase Bill</option>
              </Select>
            </Field>
            <Field label="Due Date"><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
          </div>
          <Field label="Client Legal Name"><Input value={clientName} onChange={(e) => setClientName(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Client GSTIN"><Input value={clientGstin} onChange={(e) => setClientGstin(e.target.value.toUpperCase())} className="font-mono" /></Field>
            <Field label="Place of Supply">
              <Select value={posCode} onChange={(e) => setPosCode(e.target.value)}>
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Line Item Description"><Input value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
          <div className="grid grid-cols-4 gap-2">
            <Field label="SAC/HSN"><Input value={hsnSac} onChange={(e) => setHsnSac(e.target.value)} className="font-mono" /></Field>
            <Field label="Rate (₹)"><Input type="number" value={rate} onChange={(e) => setRate(e.target.value)} className="font-mono" /></Field>
            <Field label="Disc %"><Input type="number" value={discount} onChange={(e) => setDiscount(e.target.value)} className="font-mono" /></Field>
            <Field label="GST %">
              <Select value={gstRate} onChange={(e) => setGstRate(e.target.value)}>
                {[0, 5, 12, 18, 28].map((r) => <option key={r} value={String(r)}>{r}%</option>)}
              </Select>
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button disabled={!clientName || !Number(rate) || createMut.isPending} onClick={() => createMut.mutate()}>Issue Invoice</Button>
          </div>
        </div>
      </Modal>

      {/* Record Payment Modal */}
      <Modal open={Boolean(payTarget)} onClose={() => setPayTarget(null)} title={`Record Receipt — ${payTarget?.invoiceNo}`} maxWidth="max-w-md">
        <div className="space-y-3">
          <Field label="Amount Received (₹)"><Input type="number" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="font-mono" /></Field>
          <Field label="Mode">
            <Select value={payMode} onChange={(e) => setPayMode(e.target.value as 'NEFT/RTGS' | 'UPI' | 'Cheque' | 'Cash')}>
              <option value="NEFT/RTGS">NEFT/RTGS</option>
              <option value="UPI">UPI</option>
              <option value="Cheque">Cheque</option>
              <option value="Cash">Cash</option>
            </Select>
          </Field>
          <Field label="UTR / Reference No"><Input value={payRef} onChange={(e) => setPayRef(e.target.value)} className="font-mono" /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setPayTarget(null)}>Cancel</Button>
            <Button disabled={!Number(payAmount) || !payRef || payMut.isPending} onClick={() => payMut.mutate()}>Save Receipt</Button>
          </div>
        </div>
      </Modal>

      {/* Printable Invoice Sheet Modal */}
      <Modal open={Boolean(previewInv)} onClose={() => setPreviewInv(null)} title="Tax Invoice Preview" maxWidth="max-w-2xl">
        {previewInv && data && (
          <div className="space-y-6 text-slate-900 dark:text-slate-100">
            <div className="flex justify-between items-start border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <p className="text-lg font-bold font-display">{data.firm.name}</p>
                <p className="text-xs text-slate-500 mt-0.5">{data.firm.address}</p>
                <p className="text-xs font-mono text-slate-500">PAN: {data.firm.pan} · FRN: {data.firm.firmRegistrationNo}</p>
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold">{previewInv.docType}</p>
                <p className="text-sm font-mono font-semibold">{previewInv.invoiceNo}</p>
                <p className="text-xs font-mono text-slate-500">Issued: {formatDateIN(previewInv.issueDate)}</p>
              </div>
            </div>
            <div className="text-xs">
              <p className="text-slate-500">Billed To:</p>
              <p className="font-semibold text-sm mt-0.5">{previewInv.clientName}</p>
              <p className="text-slate-500">{previewInv.clientAddress}</p>
              <p className="font-mono text-slate-500">GSTIN: {previewInv.clientGstin} · Place of Supply: {previewInv.placeOfSupplyCode}</p>
            </div>
            <table className="w-full text-xs border-t border-b border-slate-200 dark:border-slate-800">
              <thead>
                <tr className="text-left text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2">Description</th>
                  <th className="py-2">SAC/HSN</th>
                  <th className="py-2 text-right">Qty</th>
                  <th className="py-2 text-right">Rate</th>
                  <th className="py-2 text-right">GST</th>
                </tr>
              </thead>
              <tbody>
                {previewInv.lines.map((l, i) => (
                  <tr key={i} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2">{l.description}</td>
                    <td className="py-2 font-mono">{l.hsnSac}</td>
                    <td className="py-2 text-right font-mono">{l.quantity}</td>
                    <td className="py-2 text-right font-mono">{formatINR(l.rate)}</td>
                    <td className="py-2 text-right font-mono">{l.gstRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="ml-auto max-w-xs space-y-1 text-xs font-mono tabular-nums">
              <div className="flex justify-between"><span className="font-sans text-slate-500">Taxable Value</span><span>{formatINR(previewInv.taxableValue)}</span></div>
              {previewInv.cgst > 0 && <div className="flex justify-between"><span className="font-sans text-slate-500">CGST</span><span>{formatINR(previewInv.cgst)}</span></div>}
              {previewInv.sgst > 0 && <div className="flex justify-between"><span className="font-sans text-slate-500">SGST</span><span>{formatINR(previewInv.sgst)}</span></div>}
              {previewInv.igst > 0 && <div className="flex justify-between"><span className="font-sans text-slate-500">IGST</span><span>{formatINR(previewInv.igst)}</span></div>}
              <div className="flex justify-between pt-2 border-t border-slate-300 dark:border-slate-700 font-semibold text-sm">
                <span className="font-sans">Grand Total</span><span>{formatINR(previewInv.grandTotal)}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 no-print pt-2">
              <Button variant="outline" onClick={() => setPreviewInv(null)}>Close</Button>
              <Button onClick={() => window.print()}><Printer className="w-4 h-4" /> Print / Save PDF</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
