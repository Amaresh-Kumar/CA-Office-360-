import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import {
  Button,
  ErrorBanner,
  Panel,
  SectionHeader,
  StatusText,
  TableSkeleton,
} from '@/components/ui/primitives';
import { apiFetch, formatDateIN, formatINR, formatINRCompact } from '@/lib/utils';
import type { ModuleKey } from '@/lib/types';

interface DashboardData {
  kpis: {
    revenue: number;
    netProfit: number;
    cashAndBank: number;
    netGstPayable: number;
    receivables: number;
    overdueCount: number;
    clientCount: number;
    pendingTasks: number;
    openObservations: number;
    draftVouchers: number;
  };
  monthlyPerformance: Array<{
    month: string;
    revenue: number;
    expense: number;
    gstOut: number;
    gstItc: number;
  }>;
  upcomingCompliance: Array<{
    id: string;
    title: string;
    category: string;
    dueDate: string;
    priority: string;
    status: string;
    assignedToName: string;
  }>;
  pendingApprovals: Array<{
    id: string;
    module: string;
    ref: string;
    title: string;
    amount: number;
  }>;
  recentActivity: Array<{
    id: string;
    actorName: string;
    action: string;
    summary: string;
    timestamp: string;
  }>;
}

export function Dashboard({
  companyId,
  onNavigate,
}: {
  companyId: string;
  onNavigate: (mod: ModuleKey) => void;
}) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard', companyId],
    queryFn: () => apiFetch<DashboardData>('/api/dashboard'),
  });

  if (error) return <ErrorBanner message={(error as Error).message} />;

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Practice & Financial Overview"
        description="Consolidated KPIs, statutory compliance deadlines, and maker-checker review queue."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => onNavigate('ai')}>
              Run AI Audit Check
            </Button>
            <Button size="sm" onClick={() => onNavigate('accounting')}>
              New Journal Entry
            </Button>
          </>
        }
      />

      {/* Primary KPI Strip */}
      {isLoading || !data ? (
        <Panel>
          <TableSkeleton rows={2} cols={5} />
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
            <div className="p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Posted Revenue</p>
              <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {formatINRCompact(data.kpis.revenue)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                Net Profit {formatINRCompact(data.kpis.netProfit)}
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Cash &amp; Bank Balance</p>
              <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {formatINRCompact(data.kpis.cashAndBank)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {data.kpis.draftVouchers} draft voucher(s) pending
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Est. GST Payable</p>
              <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {formatINRCompact(data.kpis.netGstPayable)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                After matched GSTR-2B ITC
              </p>
            </div>
            <div className="p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Firm Receivables</p>
              <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {formatINRCompact(data.kpis.receivables)}
              </p>
              <p className="text-[11px] text-red-700 dark:text-red-400 mt-1">
                {data.kpis.overdueCount} overdue invoice(s)
              </p>
            </div>
            <div className="p-4 col-span-2 lg:col-span-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Active Compliance</p>
              <p className="text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
                {data.kpis.pendingTasks}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                {data.kpis.clientCount} clients · {data.kpis.openObservations} audit observations
              </p>
            </div>
          </div>

          {/* Analytics Charts */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <Panel className="xl:col-span-7 p-5">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Revenue vs Operating Expenses (FY 2026-27)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Monthly INR figures</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('accounting')}
                  className="text-xs font-medium text-[#1e4d8c] dark:text-sky-400 inline-flex items-center gap-1 hover:underline cursor-pointer"
                >
                  Statements <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthlyPerformance} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `₹${(v / 100000).toFixed(0)}L`}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [formatINR(Number(val)), '']}
                      contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#cbd5e1' }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="revenue" name="Revenue" fill="#0f2744" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="expense" name="Expenses" fill="#64748b" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel className="xl:col-span-5 p-5">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    GST Output Liability vs Eligible ITC
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Monthly utilization overview</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('gst')}
                  className="text-xs font-medium text-[#1e4d8c] dark:text-sky-400 inline-flex items-center gap-1 hover:underline cursor-pointer"
                >
                  GST Desk <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthlyPerformance.slice(-6)} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [formatINR(Number(val)), '']}
                      contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#cbd5e1' }}
                    />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="gstOut" name="Output Tax" fill="#1e4d8c" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="gstItc" name="Matched ITC" fill="#0f766e" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          {/* Operational Queues */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <Panel className="xl:col-span-7 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Upcoming Statutory Compliance Deadlines
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('compliance')}
                  className="text-xs font-medium text-[#1e4d8c] dark:text-sky-400 hover:underline cursor-pointer"
                >
                  View all
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4 font-medium">Filing / Task</th>
                      <th className="py-2.5 px-3 font-medium">Category</th>
                      <th className="py-2.5 px-3 font-medium">Due Date</th>
                      <th className="py-2.5 px-3 font-medium">Assignee</th>
                      <th className="py-2.5 px-4 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {data.upcomingCompliance.map((task) => (
                      <tr key={task.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-4 text-slate-900 dark:text-slate-100 font-medium">{task.title}</td>
                        <td className="py-2.5 px-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">{task.category}</td>
                        <td className="py-2.5 px-3 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatDateIN(task.dueDate)}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">{task.assignedToName}</td>
                        <td className="py-2.5 px-4 text-right">
                          <StatusText status={task.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            <Panel className="xl:col-span-5 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Partner Approval Queue
                </h2>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.pendingApprovals.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500 dark:text-slate-400 text-center">
                    All vouchers, returns, and reviews are cleared.
                  </p>
                ) : (
                  data.pendingApprovals.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        const modMap: Record<string, ModuleKey> = {
                          Accounting: 'accounting',
                          GST: 'gst',
                          'Income Tax': 'income-tax',
                          Audit: 'audit',
                        };
                        onNavigate(modMap[item.module] || 'dashboard');
                      }}
                      className="w-full text-left px-5 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          {item.module} · <span className="font-mono">{item.ref}</span>
                        </span>
                        {item.amount > 0 && (
                          <span className="font-mono tabular-nums text-slate-900 dark:text-slate-200 font-medium">
                            {formatINR(item.amount)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200 mt-1 line-clamp-1">
                        {item.title}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </Panel>
          </div>

          {/* Recent Audit Trail */}
          <Panel className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent Transaction &amp; Compliance Audit Trail
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="text-xs font-medium text-[#1e4d8c] dark:text-sky-400 hover:underline cursor-pointer"
              >
                Full log
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {data.recentActivity.map((log) => (
                <div key={log.id} className="px-5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
                  <div className="text-slate-800 dark:text-slate-200">
                    <span className="font-medium">{log.actorName}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span>{log.summary}</span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                    {formatDateIN(log.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
