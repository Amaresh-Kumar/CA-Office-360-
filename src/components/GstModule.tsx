import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  ErrorBanner,
  Field,
  Input,
  Modal,
  Panel,
  SectionHeader,
  SegmentedTabs,
  Select,
  StatusText,
  TableSkeleton,
} from '@/components/ui/primitives';
import { INDIAN_STATES, apiFetch, exportCsv, formatDateIN, formatINR } from '@/lib/utils';

interface GstTxn {
  id: string;
  period: string;
  direction: 'Outward' | 'Inward';
  invoiceNo: string;
  invoiceDate: string;
  partyName: string;
  partyGstin: string;
  placeOfSupplyCode: string;
  hsnSac: string;
  taxableValue: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  totalValue: number;
  itcEligible: boolean;
  itcClaimed: boolean;
  reconciliationStatus: 'Matched' | 'Mismatch' | 'Missing in GSTR-2B' | 'Pending';
  eInvoiceIrn?: string;
  eWayBillNo?: string;
}

interface GstReturn {
  id: string;
  returnType: 'GSTR-1' | 'GSTR-3B' | 'GSTR-9';
  period: string;
  dueDate: string;
  status: string;
  outputTaxTotal: number;
  itcTotal: number;
  netPayable: number;
  challanNo?: string;
  arnNumber?: string;
  portalVerificationResponse?: string;
  preparedBy: string;
}

interface GstOverview {
  company?: { name: string; gstin: string; state: string; stateCode: string };
  transactions: GstTxn[];
  returns: GstReturn[];
  rule?: { version: string; effectiveFrom: string; notes: string };
}

export function GstModule({ companyId }: { companyId: string }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'registers' | 'returns' | 'itc-recon'>('registers');
  const [addOpen, setAddOpen] = useState(false);
  const [confirmReturn, setConfirmReturn] = useState<GstReturn | null>(null);
  const [arnInput, setArnInput] = useState('');
  const [challanInput, setChallanInput] = useState('');
  const [prepPeriod, setPrepPeriod] = useState('2026-12');
  const [prepType, setPrepType] = useState<'GSTR-1' | 'GSTR-3B'>('GSTR-3B');

  const [direction, setDirection] = useState<'Outward' | 'Inward'>('Outward');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('2026-12-18');
  const [partyName, setPartyName] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [posCode, setPosCode] = useState('27');
  const [hsnSac, setHsnSac] = useState('998222');
  const [taxableValue, setTaxableValue] = useState('');
  const [gstRate, setGstRate] = useState('18');
  const [eWayBillNo, setEWayBillNo] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['gst', companyId],
    queryFn: () => apiFetch<GstOverview>('/api/gst/overview'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['gst'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const addTxnMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/gst/transactions', {
        method: 'POST',
        body: JSON.stringify({
          direction,
          invoiceNo,
          invoiceDate,
          partyName,
          partyGstin: partyGstin || 'URP',
          placeOfSupplyCode: posCode,
          hsnSac,
          taxableValue: Number(taxableValue),
          gstRate: Number(gstRate),
          eWayBillNo: eWayBillNo || undefined,
        }),
      }),
    onSuccess: () => {
      toast.success('GST transaction recorded with CGST/SGST/IGST split.');
      setAddOpen(false);
      setInvoiceNo('');
      setPartyName('');
      setTaxableValue('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const prepareMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/gst/returns/prepare', {
        method: 'POST',
        body: JSON.stringify({ returnType: prepType, period: prepPeriod }),
      }),
    onSuccess: () => {
      toast.success(`${prepType} prepared for GSTN portal review & export.`);
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const confirmFilingMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/gst/returns/${confirmReturn?.id}/confirm-filing`, {
        method: 'POST',
        body: JSON.stringify({ arnNumber: arnInput, challanNo: challanInput || undefined }),
      }),
    onSuccess: () => {
      toast.success('Verified ARN recorded. Return status updated to Filed.');
      setConfirmReturn(null);
      setArnInput('');
      setChallanInput('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reconMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: GstTxn['reconciliationStatus'] }) =>
      apiFetch(`/api/gst/transactions/${id}/reconcile`, {
        method: 'POST',
        body: JSON.stringify({ reconciliationStatus: status, itcClaimed: status === 'Matched' }),
      }),
    onSuccess: () => {
      toast.success('GSTR-2B reconciliation status updated.');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  const outwardTax = (data?.transactions ?? []).filter((t) => t.direction === 'Outward').reduce((s, t) => s + t.cgst + t.sgst + t.igst, 0);
  const eligibleItc = (data?.transactions ?? []).filter((t) => t.direction === 'Inward' && t.itcEligible && t.reconciliationStatus === 'Matched').reduce((s, t) => s + t.cgst + t.sgst + t.igst, 0);
  const atRiskItc = (data?.transactions ?? []).filter((t) => t.direction === 'Inward' && t.reconciliationStatus !== 'Matched').reduce((s, t) => s + t.cgst + t.sgst + t.igst, 0);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="GST Management & Returns"
        description={`GSTIN ${data?.company?.gstin || '—'} · Returns remain unfiled until a verified GSTN ARN confirms filing.`}
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (!data) return;
                exportCsv(
                  'gst_register.csv',
                  ['Direction', 'Invoice No', 'Date', 'Party', 'GSTIN', 'HSN', 'Taxable', 'CGST', 'SGST', 'IGST', 'Status'],
                  data.transactions.map((t) => [t.direction, t.invoiceNo, t.invoiceDate, t.partyName, t.partyGstin, t.hsnSac, t.taxableValue, t.cgst, t.sgst, t.igst, t.reconciliationStatus]),
                );
                toast.success('GST register exported.');
              }}
            >
              <Download className="w-3.5 h-3.5" /> Export Register
            </Button>
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Record GST Invoice
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Output Tax Liability</p>
          <p className="text-lg font-semibold font-mono tabular-nums mt-1">{formatINR(outwardTax)}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Matched Input Tax Credit</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">{formatINR(eligibleItc)}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">ITC Pending / GSTR-2B Mismatch</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">{formatINR(atRiskItc)}</p>
        </div>
      </div>

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'registers', label: 'Sales & Purchase Registers', count: data?.transactions.length },
          { id: 'returns', label: 'GSTR-1 & GSTR-3B Returns', count: data?.returns.length },
          { id: 'itc-recon', label: 'GSTR-2B ITC Reconciliation' },
        ]}
      />

      {isLoading || !data ? (
        <Panel><TableSkeleton rows={5} cols={7} /></Panel>
      ) : (
        <>
          {tab === 'registers' && (
            <Panel className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Type</th>
                      <th className="py-2.5 px-3 font-medium">Invoice / Date</th>
                      <th className="py-2.5 px-3 font-medium">Party &amp; GSTIN</th>
                      <th className="py-2.5 px-3 font-medium">HSN/SAC</th>
                      <th className="py-2.5 px-3 font-medium text-right">Taxable</th>
                      <th className="py-2.5 px-3 font-medium text-right">CGST+SGST</th>
                      <th className="py-2.5 px-3 font-medium text-right">IGST</th>
                      <th className="py-2.5 px-4 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {data.transactions.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400">{t.direction}</td>
                        <td className="py-2.5 px-3 text-xs">
                          <p className="font-mono font-medium text-slate-900 dark:text-slate-100">{t.invoiceNo}</p>
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums">{formatDateIN(t.invoiceDate)}</p>
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{t.partyName}</p>
                          <p className="text-[11px] font-mono text-slate-500">{t.partyGstin} · POS {t.placeOfSupplyCode}</p>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs text-slate-600 dark:text-slate-400">{t.hsnSac} ({t.gstRate}%)</td>
                        <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-right">{formatINR(t.taxableValue)}</td>
                        <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-right">{t.cgst + t.sgst > 0 ? formatINR(t.cgst + t.sgst) : '—'}</td>
                        <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-right">{t.igst > 0 ? formatINR(t.igst) : '—'}</td>
                        <td className="py-2.5 px-4 text-right"><StatusText status={t.reconciliationStatus} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          {tab === 'returns' && (
            <div className="space-y-4">
              <Panel className="p-4 flex flex-wrap items-end gap-3">
                <div className="w-36">
                  <Field label="Return Type">
                    <Select value={prepType} onChange={(e) => setPrepType(e.target.value as 'GSTR-1' | 'GSTR-3B')}>
                      <option value="GSTR-1">GSTR-1</option>
                      <option value="GSTR-3B">GSTR-3B</option>
                    </Select>
                  </Field>
                </div>
                <div className="w-40">
                  <Field label="Period">
                    <Input type="month" value={prepPeriod} onChange={(e) => setPrepPeriod(e.target.value)} />
                  </Field>
                </div>
                <Button size="sm" onClick={() => prepareMut.mutate()} disabled={prepareMut.isPending}>
                  Prepare Return Draft
                </Button>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 ml-auto">
                  Rule v{data.rule?.version} · Effective {formatDateIN(data.rule?.effectiveFrom)}
                </span>
              </Panel>

              <Panel className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                        <th className="py-2.5 px-4 font-medium">Return</th>
                        <th className="py-2.5 px-3 font-medium">Period / Due</th>
                        <th className="py-2.5 px-3 font-medium text-right">Output Tax</th>
                        <th className="py-2.5 px-3 font-medium text-right">ITC Utilized</th>
                        <th className="py-2.5 px-3 font-medium text-right">Net Payable</th>
                        <th className="py-2.5 px-3 font-medium">Status / ARN</th>
                        <th className="py-2.5 px-4 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {data.returns.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-4 font-semibold text-xs text-slate-900 dark:text-slate-100">{r.returnType}</td>
                          <td className="py-2.5 px-3 text-xs font-mono tabular-nums">{r.period} · Due {formatDateIN(r.dueDate)}</td>
                          <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-right">{formatINR(r.outputTaxTotal)}</td>
                          <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-right">{formatINR(r.itcTotal)}</td>
                          <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-right font-medium">{formatINR(r.netPayable)}</td>
                          <td className="py-2.5 px-3">
                            <StatusText status={r.status} />
                            {r.arnNumber && <p className="text-[11px] font-mono text-slate-500 mt-0.5">ARN: {r.arnNumber}</p>}
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            {r.status !== 'Filed (Confirmed)' ? (
                              <Button size="sm" variant="outline" onClick={() => setConfirmReturn(r)}>
                                Confirm GSTN ARN
                              </Button>
                            ) : (
                              <span className="text-[11px] text-slate-400">Verified</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          )}

          {tab === 'itc-recon' && (
            <Panel className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Vendor Invoice</th>
                      <th className="py-2.5 px-3 font-medium">Supplier</th>
                      <th className="py-2.5 px-3 font-medium text-right">Eligible GST</th>
                      <th className="py-2.5 px-3 font-medium">2B Status</th>
                      <th className="py-2.5 px-4 font-medium text-right">Reconcile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {data.transactions.filter((t) => t.direction === 'Inward').map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 font-mono text-xs">{t.invoiceNo}</td>
                        <td className="py-2.5 px-3 text-xs">{t.partyName} · <span className="font-mono text-slate-500">{t.partyGstin}</span></td>
                        <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-right">{formatINR(t.cgst + t.sgst + t.igst)}</td>
                        <td className="py-2.5 px-3"><StatusText status={t.reconciliationStatus} /></td>
                        <td className="py-2.5 px-4 text-right space-x-2">
                          <Button size="sm" variant="outline" onClick={() => reconMut.mutate({ id: t.id, status: 'Matched' })}>
                            Mark Matched
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => reconMut.mutate({ id: t.id, status: 'Missing in GSTR-2B' })}>
                            Hold ITC
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </>
      )}

      {/* Add GST Record Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Record GST Transaction" maxWidth="max-w-lg">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Supply Direction">
              <Select value={direction} onChange={(e) => setDirection(e.target.value as 'Outward' | 'Inward')}>
                <option value="Outward">Outward (Sales)</option>
                <option value="Inward">Inward (Purchase / ITC)</option>
              </Select>
            </Field>
            <Field label="Invoice Date">
              <Input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Invoice No">
              <Input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} placeholder="INV-26-109" className="font-mono" />
            </Field>
            <Field label="HSN / SAC">
              <Input value={hsnSac} onChange={(e) => setHsnSac(e.target.value)} className="font-mono" />
            </Field>
          </div>
          <Field label="Party Name">
            <Input value={partyName} onChange={(e) => setPartyName(e.target.value)} placeholder="Supplier or Customer Legal Name" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Party GSTIN">
              <Input value={partyGstin} onChange={(e) => setPartyGstin(e.target.value.toUpperCase())} placeholder="27AAACB1234F1Z5" className="font-mono" />
            </Field>
            <Field label="Place of Supply">
              <Select value={posCode} onChange={(e) => setPosCode(e.target.value)}>
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Taxable Value (₹)">
              <Input type="number" min="1" value={taxableValue} onChange={(e) => setTaxableValue(e.target.value)} className="font-mono" />
            </Field>
            <Field label="GST Rate (%)">
              <Select value={gstRate} onChange={(e) => setGstRate(e.target.value)}>
                {[0, 5, 12, 18, 28].map((r) => <option key={r} value={String(r)}>{r}%</option>)}
              </Select>
            </Field>
          </div>
          <Field label="E-Way Bill No (optional)">
            <Input value={eWayBillNo} onChange={(e) => setEWayBillNo(e.target.value)} className="font-mono" placeholder="12-digit EWB number" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button disabled={!invoiceNo || !partyName || !Number(taxableValue) || addTxnMut.isPending} onClick={() => addTxnMut.mutate()}>
              Save Record
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirm GSTN ARN Modal */}
      <Modal
        open={Boolean(confirmReturn)}
        onClose={() => setConfirmReturn(null)}
        title={`Confirm Portal Filing — ${confirmReturn?.returnType} (${confirmReturn?.period})`}
        description="Only mark a return as filed after obtaining a verified Acknowledgement Reference Number (ARN) from gst.gov.in."
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <Field label="Verified GSTN ARN">
            <Input value={arnInput} onChange={(e) => setArnInput(e.target.value.toUpperCase())} placeholder="AA271226482910Z" className="font-mono" />
          </Field>
          <Field label="CPIN / Challan No (if tax paid)">
            <Input value={challanInput} onChange={(e) => setChallanInput(e.target.value.toUpperCase())} placeholder="CPIN26122700192841" className="font-mono" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setConfirmReturn(null)}>Cancel</Button>
            <Button disabled={arnInput.trim().length < 10 || confirmFilingMut.isPending} onClick={() => confirmFilingMut.mutate()}>
              Confirm as Filed
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
