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
  Textarea,
} from '@/components/ui/primitives';
import { apiFetch, formatDateIN } from '@/lib/utils';
import type { ClientCompany } from '@/lib/types';

interface AuditEngagement {
  id: string;
  companyId: string;
  financialYear: string;
  auditType: string;
  title: string;
  riskRating: string;
  status: string;
  startDate: string;
  targetEndDate: string;
  checklists: Array<{ id: string; area: string; procedure: string; status: string; assignedTo: string; evidenceRef?: string }>;
  observations: Array<{ id: string; severity: string; title: string; finding: string; recommendation: string; status: string; createdBy: string; createdAt: string }>;
  workingPapers: Array<{ id: string; refCode: string; title: string; preparedBy: string; status: string; updatedAt: string }>;
  reviewerComments: Array<{ id: string; author: string; role: string; comment: string; createdAt: string }>;
  udin?: string;
  approvedBy?: string;
}

export function AuditModule() {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [obsOpen, setObsOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [udin, setUdin] = useState('');

  // Create engagement
  const [engCompanyId, setEngCompanyId] = useState('');
  const [engType, setEngType] = useState('Statutory Audit');
  const [engTitle, setEngTitle] = useState('');
  const [engRisk, setEngRisk] = useState('Medium');
  const [engEnd, setEngEnd] = useState('2027-02-28');

  // Observation
  const [obsSeverity, setObsSeverity] = useState('Medium');
  const [obsTitle, setObsTitle] = useState('');
  const [obsFinding, setObsFinding] = useState('');
  const [obsRec, setObsRec] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['audit'],
    queryFn: () => apiFetch<{ engagements: AuditEngagement[]; companies: ClientCompany[] }>('/api/audit/engagements'),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['audit'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/audit/engagements', {
        method: 'POST',
        body: JSON.stringify({
          companyId: engCompanyId || data?.companies[0]?.id,
          auditType: engType,
          title: engTitle,
          riskRating: engRisk,
          targetEndDate: engEnd,
        }),
      }),
    onSuccess: () => {
      toast.success('Audit engagement created.');
      setCreateOpen(false);
      setEngTitle('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const chkMut = useMutation({
    mutationFn: ({ id, chkId, status }: { id: string; chkId: string; status: string }) =>
      apiFetch(`/api/audit/engagements/${id}/checklist/${chkId}`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => invalidate(),
  });

  const obsMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/audit/engagements/${active?.id}/observations`, {
        method: 'POST',
        body: JSON.stringify({ severity: obsSeverity, title: obsTitle, finding: obsFinding, recommendation: obsRec }),
      }),
    onSuccess: () => {
      toast.success('Audit observation logged.');
      setObsOpen(false);
      setObsTitle('');
      setObsFinding('');
      setObsRec('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const commentMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/audit/engagements/${active?.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ comment: commentText }),
      }),
    onSuccess: () => {
      setCommentText('');
      toast.success('Reviewer comment added.');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const approveMut = useMutation({
    mutationFn: () =>
      apiFetch(`/api/audit/engagements/${active?.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ udin: udin || undefined }),
      }),
    onSuccess: () => {
      toast.success('Audit engagement approved & signed off.');
      setApproveOpen(false);
      setUdin('');
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  const active = data?.engagements.find((e) => e.id === selectedId) || data?.engagements[0];
  const companyName = (cid: string) => data?.companies.find((c) => c.id === cid)?.name || cid;

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Audit & Assurance Workspace"
        description="Statutory, internal, and tax audits with maker-checker checklists, observations, working papers, and UDIN sign-off."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> New Engagement
          </Button>
        }
      />

      {isLoading || !data ? (
        <Panel><TableSkeleton rows={5} cols={4} /></Panel>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <Panel className="xl:col-span-4 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Engagements ({data.engagements.length})
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {data.engagements.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setSelectedId(e.id)}
                  className={`w-full text-left px-4 py-3 cursor-pointer transition-colors ${
                    active?.id === e.id ? 'bg-slate-100 dark:bg-slate-800/70' : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <div className="flex justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">{e.title}</span>
                    <StatusText status={e.status} />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {e.auditType} · {companyName(e.companyId)}
                  </p>
                </button>
              ))}
            </div>
          </Panel>

          <div className="xl:col-span-8 space-y-5">
            {active && (
              <>
                <Panel className="p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{active.title}</h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {companyName(active.companyId)} · {active.auditType} · Risk: {active.riskRating} · Target {formatDateIN(active.targetEndDate)}
                      </p>
                      {active.udin && (
                        <p className="text-xs font-mono text-emerald-700 dark:text-emerald-400 mt-1">
                          Finalized UDIN: {active.udin} (by {active.approvedBy})
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => setObsOpen(true)}>
                        Add Observation
                      </Button>
                      {active.status !== 'Finalized' && (
                        <Button size="sm" onClick={() => setApproveOpen(true)}>
                          Review &amp; Approve
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Checklist */}
                  <div>
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">Audit Checklist &amp; Verification</h3>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-md">
                      {active.checklists.map((c) => (
                        <div key={c.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                          <div>
                            <p className="font-medium text-slate-900 dark:text-slate-100">{c.area}</p>
                            <p className="text-slate-500 dark:text-slate-400 mt-0.5">{c.procedure}</p>
                          </div>
                          <Select
                            value={c.status}
                            onChange={(e) => chkMut.mutate({ id: active.id, chkId: c.id, status: e.target.value })}
                            className="w-36 h-8 text-xs shrink-0"
                          >
                            {['Pending', 'In Progress', 'Verified', 'Exception'].map((s) => <option key={s} value={s}>{s}</option>)}
                          </Select>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Observations */}
                  <div>
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                      Observations &amp; Exceptions ({active.observations.length})
                    </h3>
                    {active.observations.length === 0 ? (
                      <p className="text-xs text-slate-500">No open audit exceptions recorded.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {active.observations.map((o) => (
                          <div key={o.id} className="p-3 rounded-md border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                            <div className="flex justify-between gap-2">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">{o.title}</span>
                              <StatusText status={`${o.severity} · ${o.status}`} />
                            </div>
                            <p className="text-slate-600 dark:text-slate-300">{o.finding}</p>
                            <p className="text-slate-500 dark:text-slate-400">Recommendation: {o.recommendation}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Reviewer Comments */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Partner Reviewer Comments</h3>
                    {active.reviewerComments.map((c) => (
                      <div key={c.id} className="text-xs bg-slate-50 dark:bg-slate-800/50 rounded-md p-2.5">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{c.author}</span>
                        <span className="text-slate-400 mx-1.5">·</span>
                        <span className="text-slate-500 font-mono text-[11px]">{formatDateIN(c.createdAt)}</span>
                        <p className="text-slate-700 dark:text-slate-300 mt-1">{c.comment}</p>
                      </div>
                    ))}
                    <div className="flex gap-2 pt-1">
                      <Input
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder="Add review note or clearance condition..."
                      />
                      <Button size="sm" variant="outline" disabled={!commentText.trim()} onClick={() => commentMut.mutate()}>
                        Post Note
                      </Button>
                    </div>
                  </div>
                </Panel>
              </>
            )}
          </div>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Audit Engagement" maxWidth="max-w-md">
        <div className="space-y-3">
          <Field label="Client Company">
            <Select value={engCompanyId || data?.companies[0]?.id || ''} onChange={(e) => setEngCompanyId(e.target.value)}>
              {(data?.companies ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Audit Type">
              <Select value={engType} onChange={(e) => setEngType(e.target.value)}>
                <option value="Statutory Audit">Statutory Audit</option>
                <option value="Internal Audit">Internal Audit</option>
                <option value="Tax Audit (Sec 44AB)">Tax Audit (Sec 44AB)</option>
              </Select>
            </Field>
            <Field label="Risk Rating">
              <Select value={engRisk} onChange={(e) => setEngRisk(e.target.value)}>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </Select>
            </Field>
          </div>
          <Field label="Engagement Title"><Input value={engTitle} onChange={(e) => setEngTitle(e.target.value)} placeholder="FY 2026-27 Statutory Audit" /></Field>
          <Field label="Target Completion Date"><Input type="date" value={engEnd} onChange={(e) => setEngEnd(e.target.value)} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button disabled={!engTitle.trim() || createMut.isPending} onClick={() => createMut.mutate()}>Create</Button>
          </div>
        </div>
      </Modal>

      <Modal open={obsOpen} onClose={() => setObsOpen(false)} title="Log Audit Observation" maxWidth="max-w-md">
        <div className="space-y-3">
          <Field label="Severity">
            <Select value={obsSeverity} onChange={(e) => setObsSeverity(e.target.value)}>
              <option value="Low">Low</option>
              <option value="Medium">Medium</option>
              <option value="High">High</option>
            </Select>
          </Field>
          <Field label="Title"><Input value={obsTitle} onChange={(e) => setObsTitle(e.target.value)} /></Field>
          <Field label="Finding"><Textarea rows={2} value={obsFinding} onChange={(e) => setObsFinding(e.target.value)} /></Field>
          <Field label="Recommendation"><Textarea rows={2} value={obsRec} onChange={(e) => setObsRec(e.target.value)} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setObsOpen(false)}>Cancel</Button>
            <Button disabled={!obsTitle || !obsFinding || obsMut.isPending} onClick={() => obsMut.mutate()}>Log Observation</Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
        title="Partner Review & UDIN Sign-Off"
        description="Only authorized Chartered Accountants / Firm Owners can approve and finalize audit reports."
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          <Field label="ICAI UDIN (optional — enter to finalize report)">
            <Input value={udin} onChange={(e) => setUdin(e.target.value.toUpperCase())} placeholder="26112458AAAAAB1234" className="font-mono" />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setApproveOpen(false)}>Cancel</Button>
            <Button disabled={approveMut.isPending} onClick={() => approveMut.mutate()}>
              {udin.trim().length >= 8 ? 'Finalize with UDIN' : 'Approve Engagement'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
