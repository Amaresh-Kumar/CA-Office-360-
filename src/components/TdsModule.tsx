import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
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
import { apiFetch, formatDateIN, formatINR } from '@/lib/utils';

interface TdsRecord {
  id: string;
  quarter: string;
  type: 'TDS' | 'TCS';
  section: string;
  deducteeName: string;
  deducteePan: string;
  paymentDate: string;
  amountPaid: number;
  ratePercent: number;
  taxDeducted: number;
  challanNo?: string;
  bsrCode?: string;
  depositedDate?: string;
  status: string;
  returnForm: string;
  form16Status: string;
}

export function TdsModule() {
  const qc = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [challanTarget, setChallanTarget] = useState<TdsRecord | null>(null);
  const [challanNo, setChallanNo] = useState('');
  const [bsrCode, setBsrCode] = useState('0510002');

  const [type, setType] = useState<'TDS' | 'TCS'>('TDS');
  const [section, setSection] = useState('194J_PROF');
  const [quarter, setQuarter] = useState<'Q1' | 'Q2' | 'Q3' | 'Q4'>('Q3');
  const [deducteeName, setDeducteeName] = useState('');
  const [deducteePan, setDeducteePan] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [ratePercent, setRatePercent] = useState('10');
  const [returnForm, setReturnForm] = useState('26Q');

  const { data, isLoading, error } = useQuery({
    queryKey: ['tds'],
    queryFn: () => apiFetch<{ records: TdsRecord[] }>('/api/tds/overview'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['tds'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const addMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/tds/records', {
        method: 'POST',
        body: JSON.stringify({
          type,
          section,
          quarter,
          deducteeName,
          deducteePan: deducteePan.toUpperCase(),
          paymentDate: '2026-12-18',
          amountPaid: Number(amountPaid),
          ratePercent: Number(ratePercent),
          returnForm,
        }),
      }),
    onSuccess: () => {
      toast.success('TDS / TCS entry saved.');
      setAddOpen(false);
      setDeducteeName('');
      setDeducteePan('');
      setAmountPaid('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const challanMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/tds/records/${challanTarget?.id}/pay-challan`, {
        method: 'POST',
        body: JSON.stringify({ challanNo, bsrCode }),
      }),
    onSuccess: () => {
      toast.success('Challan 281 deposit recorded.');
      setChallanTarget(null);
      setChallanNo('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  const pendingTax = (data?.records ?? []).filter((r) => r.status === 'Deducted').reduce((s, r) => s + r.taxDeducted, 0);
  const depositedTax = (data?.records ?? []).filter((r) => r.status !== 'Deducted').reduce((s, r) => s + r.taxDeducted, 0);

  return (
    <div className="space-y-5">
      <SectionHeader
        title="TDS & TCS Compliance Register"
        description="Track deductions u/s 192, 194C, 194I, 194J, 194Q, and 206C(1H), Challan 281 deposits, and Form 16/16A workflows."
        actions={
          <Button size="sm" onClick={() => setAddOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Record Deduction
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Pending Deposit (Challan 281)</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400 mt-1">{formatINR(pendingTax)}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Deposited to Govt Treasury</p>
          <p className="text-lg font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">{formatINR(depositedTax)}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Next Monthly Due Date</p>
          <p className="text-lg font-semibold font-mono tabular-nums mt-1">07 Jan 2027</p>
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
                  <th className="py-2.5 px-4 font-medium">Section / Form</th>
                  <th className="py-2.5 px-3 font-medium">Deductee &amp; PAN</th>
                  <th className="py-2.5 px-3 font-medium">Date / Qtr</th>
                  <th className="py-2.5 px-3 font-medium text-right">Amount Paid</th>
                  <th className="py-2.5 px-3 font-medium text-right">Tax Deducted</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 text-xs">
                      <p className="font-mono font-medium text-slate-900 dark:text-slate-100">{r.type} · {r.section}</p>
                      <p className="text-[11px] text-slate-500">Form {r.returnForm} · Cert: {r.form16Status}</p>
                    </td>
                    <td className="py-2.5 px-3 text-xs">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{r.deducteeName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{r.deducteePan}</p>
                    </td>
                    <td className="py-2.5 px-3 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {formatDateIN(r.paymentDate)} · {r.quarter}
                    </td>
                    <td className="py-2.5 px-3 text-xs font-mono tabular-nums text-right">{formatINR(r.amountPaid)}</td>
                    <td className="py-2.5 px-3 text-xs font-mono tabular-nums text-right font-medium">
                      {formatINR(r.taxDeducted)} <span className="text-[10px] text-slate-400">({r.ratePercent}%)</span>
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusText status={r.status} />
                      {r.challanNo && <p className="text-[11px] font-mono text-slate-500">{r.challanNo}</p>}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {r.status === 'Deducted' && (
                        <Button size="sm" variant="outline" onClick={() => setChallanTarget(r)}>
                          Pay Challan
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

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Record TDS / TCS Deduction" maxWidth="max-w-md">
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <Field label="Type">
              <Select value={type} onChange={(e) => setType(e.target.value as 'TDS' | 'TCS')}>
                <option value="TDS">TDS</option>
                <option value="TCS">TCS</option>
              </Select>
            </Field>
            <Field label="Quarter">
              <Select value={quarter} onChange={(e) => setQuarter(e.target.value as 'Q1' | 'Q2' | 'Q3' | 'Q4')}>
                {['Q1', 'Q2', 'Q3', 'Q4'].map((q) => <option key={q} value={q}>{q}</option>)}
              </Select>
            </Field>
            <Field label="Return">
              <Select value={returnForm} onChange={(e) => setReturnForm(e.target.value)}>
                {['24Q', '26Q', '27Q', '27EQ'].map((f) => <option key={f} value={f}>{f}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Section Code">
            <Select
              value={section}
              onChange={(e) => {
                setSection(e.target.value);
                const defaults: Record<string, string> = { '194C_IND': '1', '194C_OTH': '2', '194J_PROF': '10', '194J_TECH': '2', '194I_RENT': '10', '194H': '2', '194Q': '0.1', '206C(1H)': '0.1' };
                if (defaults[e.target.value]) setRatePercent(defaults[e.target.value]);
              }}
            >
              <option value="194J_PROF">194J — Professional Fees (10%)</option>
              <option value="194J_TECH">194J — Technical Services (2%)</option>
              <option value="194C_IND">194C — Contractor Ind/HUF (1%)</option>
              <option value="194C_OTH">194C — Contractor Company/Firm (2%)</option>
              <option value="194I_RENT">194I — Rent Land/Building (10%)</option>
              <option value="194H">194H — Commission (2%)</option>
              <option value="194Q">194Q — Purchase of Goods (0.1%)</option>
              <option value="206C(1H)">206C(1H) — TCS Sale of Goods (0.1%)</option>
            </Select>
          </Field>
          <Field label="Deductee Name"><Input value={deducteeName} onChange={(e) => setDeducteeName(e.target.value)} /></Field>
          <Field label="Deductee PAN"><Input value={deducteePan} onChange={(e) => setDeducteePan(e.target.value.toUpperCase())} placeholder="ABCDE1234F" className="font-mono" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Gross Amount (₹)"><Input type="number" value={amountPaid} onChange={(e) => setAmountPaid(e.target.value)} className="font-mono" /></Field>
            <Field label="Rate (%)"><Input type="number" step="0.1" value={ratePercent} onChange={(e) => setRatePercent(e.target.value)} className="font-mono" /></Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button disabled={!deducteeName || deducteePan.length !== 10 || !Number(amountPaid) || addMut.isPending} onClick={() => addMut.mutate()}>
              Save Entry
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(challanTarget)} onClose={() => setChallanTarget(null)} title="Record Challan 281 Deposit" maxWidth="max-w-md">
        <div className="space-y-3">
          <Field label="Challan Serial / CIN"><Input value={challanNo} onChange={(e) => setChallanNo(e.target.value)} placeholder="281-270107-1102" className="font-mono" /></Field>
          <Field label="BSR Code"><Input value={bsrCode} onChange={(e) => setBsrCode(e.target.value)} className="font-mono" /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setChallanTarget(null)}>Cancel</Button>
            <Button disabled={challanNo.length < 4 || challanMut.isPending} onClick={() => challanMut.mutate()}>
              Confirm Deposit
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
