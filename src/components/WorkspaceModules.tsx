import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Upload } from 'lucide-react';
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
import { INDIAN_STATES, apiFetch, formatDateIN, formatINRCompact, formatRoleLabel } from '@/lib/utils';
import type { ClientCompany, SafeUser, TenantFirm, UserRole } from '@/lib/types';

interface WorkspaceOverview {
  firm: TenantFirm;
  companies: ClientCompany[];
  users: SafeUser[];
  documents: Array<{
    id: string;
    companyId: string;
    title: string;
    category: string;
    financialYear: string;
    fileName: string;
    fileSizeBytes: number;
    uploadedBy: string;
    uploadedAt: string;
    portalVisible: boolean;
    verificationStatus: string;
    extractedSummary?: string;
  }>;
  tasks: Array<{
    id: string;
    companyId: string;
    title: string;
    category: string;
    dueDate: string;
    priority: string;
    status: string;
    assignedToName: string;
    description: string;
  }>;
  auditLogs: Array<{
    id: string;
    actorName: string;
    actorRole: string;
    action: string;
    entityType: string;
    summary: string;
    timestamp: string;
  }>;
}

export function ClientsModule({ onSwitchCompany }: { onSwitchCompany: (id: string) => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [entityType, setEntityType] = useState('Pvt Ltd');
  const [pan, setPan] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState('27');
  const [email, setEmail] = useState('');
  const [industry, setIndustry] = useState('Technology');

  const { data, isLoading, error } = useQuery({
    queryKey: ['workspace'],
    queryFn: () => apiFetch<WorkspaceOverview>('/api/workspace/overview'),
  });

  const addMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/clients', {
        method: 'POST',
        body: JSON.stringify({
          name,
          entityType,
          pan: pan.toUpperCase(),
          gstin: gstin.toUpperCase(),
          state: INDIAN_STATES.find((s) => s.code === stateCode)?.name || 'Maharashtra',
          stateCode,
          email,
          industry,
        }),
      }),
    onSuccess: () => {
      toast.success('Client company onboarded with default Chart of Accounts.');
      setOpen(false);
      setName('');
      setPan('');
      setGstin('');
      setEmail('');
      qc.invalidateQueries({ queryKey: ['workspace'] });
      qc.invalidateQueries({ queryKey: ['auth-me'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Clients & Multi-Company CRM"
        description="Manage legal entities, PAN/TAN/GSTIN profiles, assigned CAs, and isolated books under your firm."
        actions={<Button size="sm" onClick={() => setOpen(true)}><Plus className="w-3.5 h-3.5" /> Onboard Client</Button>}
      />

      <Panel className="overflow-hidden">
        {isLoading || !data ? <TableSkeleton rows={4} cols={6} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Client Entity</th>
                  <th className="py-2.5 px-3 font-medium">PAN / GSTIN</th>
                  <th className="py-2.5 px-3 font-medium">State / Industry</th>
                  <th className="py-2.5 px-3 font-medium text-right">Est. Turnover</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Workspace</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {data.companies.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">{c.name}</p>
                      <p className="text-[11px] text-slate-500">{c.code} · {c.entityType}</p>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">
                      <p>{c.pan}</p>
                      <p className="text-slate-500">{c.gstin || '—'}</p>
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-400">{c.state} · {c.industry}</td>
                    <td className="py-3 px-3 font-mono tabular-nums text-right">{formatINRCompact(c.turnoverINR)}</td>
                    <td className="py-3 px-3"><StatusText status={c.status} /></td>
                    <td className="py-3 px-4 text-right">
                      <Button size="sm" variant="outline" onClick={() => { onSwitchCompany(c.id); toast.success(`Switched active entity to ${c.name}`); }}>
                        Open Books
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Modal open={open} onClose={() => setOpen(false)} title="Onboard Client Company" maxWidth="max-w-md">
        <div className="space-y-3">
          <Field label="Legal Entity Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Entity Type">
              <Select value={entityType} onChange={(e) => setEntityType(e.target.value)}>
                {['Pvt Ltd', 'LLP', 'Partnership', 'Proprietorship', 'Individual', 'Public Ltd', 'Trust'].map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="State">
              <Select value={stateCode} onChange={(e) => setStateCode(e.target.value)}>
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name} ({s.code})</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="PAN"><Input value={pan} onChange={(e) => setPan(e.target.value.toUpperCase())} placeholder="ABCDE1234F" className="font-mono" /></Field>
            <Field label="GSTIN (optional)"><Input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} className="font-mono" /></Field>
          </div>
          <Field label="Contact Email"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Field label="Industry"><Input value={industry} onChange={(e) => setIndustry(e.target.value)} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={!name || pan.length !== 10 || !email || addMut.isPending} onClick={() => addMut.mutate()}>Create Entity</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function ClientPortalModule() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['workspace'],
    queryFn: () => apiFetch<WorkspaceOverview>('/api/workspace/overview'),
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Client Self-Service Portal"
        description="Dedicated client view of shared statutory acknowledgements, pending action items, and compliance status."
      />
      {isLoading || !data ? <Panel><TableSkeleton rows={4} cols={4} /></Panel> : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Panel className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Shared Documents &amp; Acknowledgements</div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {data.documents.filter((d) => d.portalVisible).map((d) => (
                <div key={d.id} className="p-4 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{d.title}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{d.category} · {d.financialYear} · {formatDateIN(d.uploadedAt)}</p>
                  </div>
                  <StatusText status={d.verificationStatus} />
                </div>
              ))}
            </div>
          </Panel>
          <Panel className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">Filing Status &amp; Requests</div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {data.tasks.map((t) => (
                <div key={t.id} className="p-4 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{t.title}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{t.category} · Due {formatDateIN(t.dueDate)}</p>
                  </div>
                  <StatusText status={t.status} />
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}

export function DocumentsModule() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Invoice');
  const [fileName, setFileName] = useState('');
  const [portalVisible, setPortalVisible] = useState(true);

  const { data, isLoading, error } = useQuery({
    queryKey: ['workspace'],
    queryFn: () => apiFetch<WorkspaceOverview>('/api/workspace/overview'),
  });

  const addMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/documents', {
        method: 'POST',
        body: JSON.stringify({ title, category, fileName: fileName || `${title}.pdf`, portalVisible }),
      }),
    onSuccess: () => {
      toast.success('Document registered in vault.');
      setOpen(false);
      setTitle('');
      setFileName('');
      qc.invalidateQueries({ queryKey: ['workspace'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Document Vault"
        description="Structured repository for GST returns, bank statements, tax notices, KYC records, and audit evidence."
        actions={<Button size="sm" onClick={() => setOpen(true)}><Upload className="w-3.5 h-3.5" /> Add Document</Button>}
      />
      <Panel className="overflow-hidden">
        {isLoading || !data ? <TableSkeleton rows={4} cols={5} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Document</th>
                  <th className="py-2.5 px-3 font-medium">Category</th>
                  <th className="py-2.5 px-3 font-medium">FY</th>
                  <th className="py-2.5 px-3 font-medium">Uploaded</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.documents.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{d.title}</p>
                      <p className="text-[11px] font-mono text-slate-500">{d.fileName} {d.portalVisible ? '· Shared with Client' : '· Internal'}</p>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{d.category}</td>
                    <td className="py-2.5 px-3 font-mono">{d.financialYear}</td>
                    <td className="py-2.5 px-3 text-slate-500">{d.uploadedBy} · {formatDateIN(d.uploadedAt)}</td>
                    <td className="py-2.5 px-4 text-right"><StatusText status={d.verificationStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Modal open={open} onClose={() => setOpen(false)} title="Register Document" maxWidth="max-w-md">
        <div className="space-y-3">
          <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              {['Invoice', 'Bank Statement', 'Tax Notice', 'Audit Evidence', 'GST Return', 'KYC', 'Payslip'].map((c) => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
          <Field label="File Name"><Input value={fileName} onChange={(e) => setFileName(e.target.value)} placeholder="document.pdf" className="font-mono" /></Field>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={portalVisible} onChange={(e) => setPortalVisible(e.target.checked)} />
            Visible in Client Portal
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={!title || addMut.isPending} onClick={() => addMut.mutate()}>Save Document</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function ComplianceModule() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('GST');
  const [dueDate, setDueDate] = useState('2027-01-11');
  const [priority, setPriority] = useState('High');

  const { data, isLoading, error } = useQuery({
    queryKey: ['workspace'],
    queryFn: () => apiFetch<WorkspaceOverview>('/api/workspace/overview'),
  });

  const addMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/compliance/tasks', {
        method: 'POST',
        body: JSON.stringify({
          companyId: data?.companies[0]?.id,
          title,
          category,
          dueDate,
          priority,
          assignedToId: data?.users[0]?.id,
        }),
      }),
    onSuccess: () => {
      toast.success('Compliance task scheduled.');
      setOpen(false);
      setTitle('');
      qc.invalidateQueries({ queryKey: ['workspace'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/api/compliance/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workspace'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Compliance Calendar & Staff Tasks"
        description="Track statutory filing deadlines across GST, Income Tax, TDS/TCS, ROC, Audit, and Payroll."
        actions={<Button size="sm" onClick={() => setOpen(true)}><Plus className="w-3.5 h-3.5" /> Add Task</Button>}
      />
      <Panel className="overflow-hidden">
        {isLoading || !data ? <TableSkeleton rows={5} cols={5} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500">
                  <th className="py-2.5 px-4 font-medium">Task</th>
                  <th className="py-2.5 px-3 font-medium">Category</th>
                  <th className="py-2.5 px-3 font-medium">Due Date</th>
                  <th className="py-2.5 px-3 font-medium">Assignee</th>
                  <th className="py-2.5 px-4 font-medium text-right">Workflow Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.tasks.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{t.title}</p>
                      <p className="text-[11px] text-slate-500">{t.priority} priority</p>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{t.category}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">{formatDateIN(t.dueDate)}</td>
                    <td className="py-2.5 px-3">{t.assignedToName}</td>
                    <td className="py-2.5 px-4 text-right">
                      <Select
                        value={t.status}
                        onChange={(e) => statusMut.mutate({ id: t.id, status: e.target.value })}
                        className="w-36 h-8 text-xs inline-block"
                      >
                        {['Pending', 'In Progress', 'Under Review', 'Completed'].map((s) => <option key={s} value={s}>{s}</option>)}
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Modal open={open} onClose={() => setOpen(false)} title="Schedule Compliance Task" maxWidth="max-w-md">
        <div className="space-y-3">
          <Field label="Title"><Input value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Category">
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                {['GST', 'Income Tax', 'TDS/TCS', 'Audit', 'ROC', 'Payroll'].map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Priority">
              <Select value={priority} onChange={(e) => setPriority(e.target.value)}>
                {['Low', 'Medium', 'High'].map((p) => <option key={p} value={p}>{p}</option>)}
              </Select>
            </Field>
            <Field label="Due Date"><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={!title || addMut.isPending} onClick={() => addMut.mutate()}>Save Task</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export function SettingsModule() {
  const qc = useQueryClient();
  const [branchOpen, setBranchOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [brName, setBrName] = useState('');
  const [brCity, setBrCity] = useState('');
  const [brStateCode, setBrStateCode] = useState('24');
  const [brGstin, setBrGstin] = useState('');

  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uRole, setURole] = useState<UserRole>('ACCOUNTANT');
  const [uDesig, setUDesig] = useState('Accountant');
  const [uPass, setUPass] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['workspace'],
    queryFn: () => apiFetch<WorkspaceOverview>('/api/workspace/overview'),
  });

  const addBranchMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/firm/branches', {
        method: 'POST',
        body: JSON.stringify({
          name: brName,
          city: brCity,
          state: INDIAN_STATES.find((s) => s.code === brStateCode)?.name || 'Gujarat',
          stateCode: brStateCode,
          address: `${brCity}, India`,
          gstin: brGstin,
        }),
      }),
    onSuccess: () => {
      toast.success('Branch added.');
      setBranchOpen(false);
      qc.invalidateQueries({ queryKey: ['workspace'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const addUserMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/firm/users', {
        method: 'POST',
        body: JSON.stringify({ name: uName, email: uEmail, role: uRole, designation: uDesig, password: uPass }),
      }),
    onSuccess: () => {
      toast.success('Team member invited.');
      setUserOpen(false);
      setUName('');
      setUEmail('');
      setUPass('');
      qc.invalidateQueries({ queryKey: ['workspace'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Firm Organization, Branches & Access Control"
        description="Multi-tenant firm settings, branch GSTINs, 10-role RBAC staff accounts, and immutable audit logs."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setBranchOpen(true)}>Add Branch</Button>
            <Button size="sm" onClick={() => setUserOpen(true)}>Add Team Member</Button>
          </>
        }
      />

      {isLoading || !data ? <Panel><TableSkeleton rows={5} cols={4} /></Panel> : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          <Panel className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
              Branches ({data.firm.branches.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {data.firm.branches.map((b) => (
                <div key={b.id} className="p-4 flex justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{b.name}</p>
                    <p className="text-slate-500 mt-0.5">{b.address}</p>
                  </div>
                  <span className="font-mono text-slate-600 dark:text-slate-400 shrink-0">{b.gstin}</span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
              Users &amp; RBAC Roles ({data.users.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {data.users.map((u) => (
                <div key={u.id} className="p-4 flex justify-between gap-3">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-slate-100">{u.name}</p>
                    <p className="text-slate-500">{u.email} · {u.designation}</p>
                  </div>
                  <span className="font-medium text-slate-700 dark:text-slate-300 shrink-0">{formatRoleLabel(u.role)}</span>
                </div>
              ))}
            </div>
          </Panel>

          <Panel className="xl:col-span-2 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
              Security &amp; Transaction Audit Trail
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {data.auditLogs.map((l) => (
                <div key={l.id} className="px-5 py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                  <div>
                    <span className="font-medium text-slate-900 dark:text-slate-100">{l.actorName}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="font-mono text-[11px] text-slate-500">{l.action}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="text-slate-700 dark:text-slate-300">{l.summary}</span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">{formatDateIN(l.timestamp)}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      <Modal open={branchOpen} onClose={() => setBranchOpen(false)} title="Add Firm Branch" maxWidth="max-w-md">
        <div className="space-y-3">
          <Field label="Branch Name"><Input value={brName} onChange={(e) => setBrName(e.target.value)} placeholder="Ahmedabad — SG Highway" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="City"><Input value={brCity} onChange={(e) => setBrCity(e.target.value)} /></Field>
            <Field label="State">
              <Select value={brStateCode} onChange={(e) => setBrStateCode(e.target.value)}>
                {INDIAN_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Branch GSTIN"><Input value={brGstin} onChange={(e) => setBrGstin(e.target.value.toUpperCase())} className="font-mono" /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setBranchOpen(false)}>Cancel</Button>
            <Button disabled={!brName || !brCity || brGstin.length < 10} onClick={() => addBranchMut.mutate()}>Save Branch</Button>
          </div>
        </div>
      </Modal>

      <Modal open={userOpen} onClose={() => setUserOpen(false)} title="Add Team Member" maxWidth="max-w-md">
        <div className="space-y-3">
          <Field label="Full Name"><Input value={uName} onChange={(e) => setUName(e.target.value)} /></Field>
          <Field label="Email"><Input type="email" value={uEmail} onChange={(e) => setUEmail(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role">
              <Select value={uRole} onChange={(e) => setURole(e.target.value as UserRole)}>
                {['FIRM_OWNER', 'CHARTERED_ACCOUNTANT', 'ACCOUNTANT', 'TAX_CONSULTANT', 'AUDITOR', 'HR_PAYROLL_MANAGER', 'BUSINESS_OWNER', 'CLIENT', 'EMPLOYEE'].map((r) => (
                  <option key={r} value={r}>{formatRoleLabel(r)}</option>
                ))}
              </Select>
            </Field>
            <Field label="Designation"><Input value={uDesig} onChange={(e) => setUDesig(e.target.value)} /></Field>
          </div>
          <Field label="Initial Password (min 8 chars)"><Input type="password" value={uPass} onChange={(e) => setUPass(e.target.value)} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setUserOpen(false)}>Cancel</Button>
            <Button disabled={!uName || !uEmail || uPass.length < 8} onClick={() => addUserMut.mutate()}>Create User</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
