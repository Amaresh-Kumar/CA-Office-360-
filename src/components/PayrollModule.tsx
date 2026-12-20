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
  SegmentedTabs,
  StatusText,
  TableSkeleton,
} from '@/components/ui/primitives';
import { apiFetch, formatDateIN, formatINR } from '@/lib/utils';

interface Employee {
  id: string;
  code: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  pan: string;
  monthlyBasic: number;
  monthlyHra: number;
  monthlySpecialAllowance: number;
  pfApplicable: boolean;
  esiApplicable: boolean;
  ptApplicable: boolean;
  annualTdsEstimate: number;
  leaveBalance: number;
  status: string;
}

interface PayrollEntry {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  designation: string;
  basic: number;
  hra: number;
  specialAllowance: number;
  grossEarnings: number;
  pfEmployee: number;
  esiEmployee: number;
  professionalTax: number;
  tdsSalary: number;
  totalDeductions: number;
  netPay: number;
}

interface PayrollRun {
  id: string;
  period: string;
  status: string;
  processedAt: string;
  approvedBy?: string;
  totalGross: number;
  totalDeductions: number;
  totalNetPay: number;
  entries: PayrollEntry[];
}

export function PayrollModule() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'runs' | 'employees'>('runs');
  const [empOpen, setEmpOpen] = useState(false);
  const [period, setPeriod] = useState('2026-12');
  const [payslip, setPayslip] = useState<{ entry: PayrollEntry; period: string } | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [dept, setDept] = useState('Audit & Assurance');
  const [desig, setDesig] = useState('');
  const [pan, setPan] = useState('');
  const [basic, setBasic] = useState('40000');
  const [hra, setHra] = useState('20000');
  const [special, setSpecial] = useState('15000');
  const [tdsAnnual, setTdsAnnual] = useState('24000');

  const { data, isLoading, error } = useQuery({
    queryKey: ['payroll'],
    queryFn: () => apiFetch<{ employees: Employee[]; runs: PayrollRun[] }>('/api/payroll/overview'),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['payroll'] });

  const addEmpMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/payroll/employees', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          department: dept,
          designation: desig,
          pan: pan.toUpperCase(),
          monthlyBasic: Number(basic),
          monthlyHra: Number(hra),
          monthlySpecialAllowance: Number(special),
          annualTdsEstimate: Number(tdsAnnual) || 0,
        }),
      }),
    onSuccess: () => {
      toast.success('Employee profile added.');
      setEmpOpen(false);
      setName('');
      setEmail('');
      setPan('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const runPayrollMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/payroll/runs', {
        method: 'POST',
        body: JSON.stringify({ period }),
      }),
    onSuccess: () => {
      toast.success(`Payroll processed for ${period}. Pending approval.`);
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const approveMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/payroll/runs/${id}/approve`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Payroll approved & marked disbursed.');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Payroll & Employee Management"
        description="Effective-dated salary structures, EPF/ESI/PT/TDS deductions, approval workflow, and printable payslips."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setEmpOpen(true)}>
              <Plus className="w-3.5 h-3.5" /> Add Employee
            </Button>
          </>
        }
      />

      <SegmentedTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'runs', label: 'Payroll Runs & Payslips', count: data?.runs.length },
          { id: 'employees', label: 'Employee Directory', count: data?.employees.length },
        ]}
      />

      {isLoading || !data ? (
        <Panel><TableSkeleton rows={5} cols={6} /></Panel>
      ) : (
        <>
          {tab === 'runs' && (
            <div className="space-y-4">
              <Panel className="p-4 flex flex-wrap items-end gap-3">
                <div className="w-44">
                  <Field label="Process Period">
                    <Input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
                  </Field>
                </div>
                <Button size="sm" onClick={() => runPayrollMut.mutate()} disabled={runPayrollMut.isPending}>
                  Run Monthly Payroll
                </Button>
              </Panel>

              {data.runs.map((run) => (
                <Panel key={run.id} className="overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold font-mono text-slate-900 dark:text-slate-100">
                        Payroll Period: {run.period}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                        Gross {formatINR(run.totalGross)} · Deductions {formatINR(run.totalDeductions)} · Net Pay {formatINR(run.totalNetPay)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusText status={run.status} />
                      {run.status === 'Pending Approval' && (
                        <Button size="sm" onClick={() => approveMut.mutate(run.id)}>Approve &amp; Disburse</Button>
                      )}
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                          <th className="py-2 px-4 font-medium">Employee</th>
                          <th className="py-2 px-3 text-right font-medium">Gross</th>
                          <th className="py-2 px-3 text-right font-medium">PF</th>
                          <th className="py-2 px-3 text-right font-medium">ESI</th>
                          <th className="py-2 px-3 text-right font-medium">PT</th>
                          <th className="py-2 px-3 text-right font-medium">TDS</th>
                          <th className="py-2 px-3 text-right font-medium">Net Pay</th>
                          <th className="py-2 px-4 text-right font-medium">Payslip</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums">
                        {run.entries.map((e) => (
                          <tr key={e.employeeId}>
                            <td className="py-2 px-4 font-sans">
                              <p className="font-medium text-slate-900 dark:text-slate-100">{e.employeeName}</p>
                              <p className="text-[11px] text-slate-500">{e.designation}</p>
                            </td>
                            <td className="py-2 px-3 text-right">{formatINR(e.grossEarnings)}</td>
                            <td className="py-2 px-3 text-right">{formatINR(e.pfEmployee)}</td>
                            <td className="py-2 px-3 text-right">{formatINR(e.esiEmployee)}</td>
                            <td className="py-2 px-3 text-right">{formatINR(e.professionalTax)}</td>
                            <td className="py-2 px-3 text-right">{formatINR(e.tdsSalary)}</td>
                            <td className="py-2 px-3 text-right font-semibold">{formatINR(e.netPay)}</td>
                            <td className="py-2 px-4 text-right">
                              <Button size="sm" variant="ghost" onClick={() => setPayslip({ entry: e, period: run.period })}>
                                <Printer className="w-3.5 h-3.5" /> View
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Panel>
              ))}
            </div>
          )}

          {tab === 'employees' && (
            <Panel className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                      <th className="py-2.5 px-4 font-medium">Employee</th>
                      <th className="py-2.5 px-3 font-medium">Department</th>
                      <th className="py-2.5 px-3 font-medium">PAN</th>
                      <th className="py-2.5 px-3 font-medium text-right">Monthly Gross</th>
                      <th className="py-2.5 px-3 font-medium text-right">Leave Bal.</th>
                      <th className="py-2.5 px-4 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                    {data.employees.map((e) => (
                      <tr key={e.id}>
                        <td className="py-2.5 px-4">
                          <p className="font-medium text-slate-900 dark:text-slate-100">{e.name}</p>
                          <p className="text-[11px] text-slate-500">{e.code} · {e.designation}</p>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{e.department}</td>
                        <td className="py-2.5 px-3 font-mono">{e.pan}</td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right">{formatINR(e.monthlyBasic + e.monthlyHra + e.monthlySpecialAllowance)}</td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right">{e.leaveBalance} d</td>
                        <td className="py-2.5 px-4 text-right"><StatusText status={e.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </>
      )}

      <Modal open={empOpen} onClose={() => setEmpOpen(false)} title="Add Employee" maxWidth="max-w-md">
        <div className="space-y-3">
          <Field label="Full Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Work Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Department"><Input value={dept} onChange={(e) => setDept(e.target.value)} /></Field>
            <Field label="Designation"><Input value={desig} onChange={(e) => setDesig(e.target.value)} /></Field>
          </div>
          <Field label="PAN"><Input value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} placeholder="ABCDE1234F" className="font-mono" /></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Basic (₹)"><Input type="number" value={basic} onChange={(e) => setBasic(e.target.value)} className="font-mono" /></Field>
            <Field label="HRA (₹)"><Input type="number" value={hra} onChange={(e) => setHra(e.target.value)} className="font-mono" /></Field>
            <Field label="Special (₹)"><Input type="number" value={special} onChange={(e) => setSpecial(e.target.value)} className="font-mono" /></Field>
          </div>
          <Field label="Estimated Annual TDS (₹)"><Input type="number" value={tdsAnnual} onChange={(e) => setTdsAnnual(e.target.value)} className="font-mono" /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setEmpOpen(false)}>Cancel</Button>
            <Button disabled={!name || !email || pan.length !== 10 || addEmpMut.isPending} onClick={() => addEmpMut.mutate()}>Add Employee</Button>
          </div>
        </div>
      </Modal>

      <Modal open={Boolean(payslip)} onClose={() => setPayslip(null)} title={`Salary Payslip — ${payslip?.period}`} maxWidth="max-w-lg">
        {payslip && (
          <div className="space-y-4 text-xs">
            <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
              <p className="text-base font-semibold text-slate-900 dark:text-slate-100">{payslip.entry.employeeName}</p>
              <p className="text-slate-500">{payslip.entry.employeeCode} · {payslip.entry.designation} · Generated {formatDateIN(new Date().toISOString())}</p>
            </div>
            <div className="grid grid-cols-2 gap-4 font-mono tabular-nums">
              <div className="space-y-1.5">
                <p className="font-sans font-semibold text-slate-600 dark:text-slate-400">Earnings</p>
                <div className="flex justify-between"><span className="font-sans">Basic</span><span>{formatINR(payslip.entry.basic)}</span></div>
                <div className="flex justify-between"><span className="font-sans">HRA</span><span>{formatINR(payslip.entry.hra)}</span></div>
                <div className="flex justify-between"><span className="font-sans">Special</span><span>{formatINR(payslip.entry.specialAllowance)}</span></div>
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-1 font-semibold"><span className="font-sans">Gross</span><span>{formatINR(payslip.entry.grossEarnings)}</span></div>
              </div>
              <div className="space-y-1.5">
                <p className="font-sans font-semibold text-slate-600 dark:text-slate-400">Deductions</p>
                <div className="flex justify-between"><span className="font-sans">PF (Emp)</span><span>{formatINR(payslip.entry.pfEmployee)}</span></div>
                <div className="flex justify-between"><span className="font-sans">ESI</span><span>{formatINR(payslip.entry.esiEmployee)}</span></div>
                <div className="flex justify-between"><span className="font-sans">Prof. Tax</span><span>{formatINR(payslip.entry.professionalTax)}</span></div>
                <div className="flex justify-between"><span className="font-sans">TDS (192)</span><span>{formatINR(payslip.entry.tdsSalary)}</span></div>
              </div>
            </div>
            <div className="flex justify-between pt-3 border-t border-slate-300 dark:border-slate-700 text-sm font-semibold">
              <span>Net Pay Credited</span>
              <span className="font-mono tabular-nums">{formatINR(payslip.entry.netPay)}</span>
            </div>
            <div className="flex justify-end gap-2 no-print">
              <Button variant="outline" onClick={() => setPayslip(null)}>Close</Button>
              <Button onClick={() => window.print()}><Printer className="w-3.5 h-3.5" /> Print Payslip</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
