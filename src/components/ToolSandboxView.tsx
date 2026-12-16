import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Play,
  Search,
  Shield,
} from 'lucide-react';
import {
  runCatalogTool,
  runDescribeTool,
  runQueryTool,
  runSearchTool,
} from '../ontology/engine';
import type {
  OntologyQueryRequest,
  OntologyRelease,
  QueryResponse,
  SearchHit,
} from '../ontology/types';

export type ToolTabId = 'query' | 'describe' | 'search' | 'catalog';

interface ToolSandboxViewProps {
  activeRelease: OntologyRelease;
  tenantId: string;
  onTenantChange: (tenantId: string) => void;
  initialQueryRequest: { query: OntologyQueryRequest; label: string } | null;
  onClearInitialQuery: () => void;
}

const DEFAULT_QUERY: OntologyQueryRequest = {
  objectType: 'InventoryBalance',
  filter: {
    stock_key: { eq: 'SKU-001' },
    warehouse_id: { eq: 'A' },
    unit: { eq: 'pcs' },
  },
  limit: 20,
};

export function ToolSandboxView({
  activeRelease,
  tenantId,
  onTenantChange,
  initialQueryRequest,
  onClearInitialQuery,
}: ToolSandboxViewProps) {
  const [activeTool, setActiveTool] = useState<ToolTabId>('query');

  // Query state
  const [queryText, setQueryText] = useState<string>(() =>
    JSON.stringify(DEFAULT_QUERY, null, 2)
  );
  const [activeLabel, setActiveLabel] = useState<string>('A 仓 SKU-001 pcs 现在有多少？');
  const [allowRestricted, setAllowRestricted] = useState<boolean>(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [queryResult, setQueryResult] = useState<QueryResponse | null>(null);
  const [clarifyNotice, setClarifyNotice] = useState<{
    question: string;
    intent: string;
    explanation: string;
  } | null>(null);

  // Describe state
  const [describeLevel, setDescribeLevel] = useState<'index' | 'domain' | 'objectType'>('objectType');
  const [describeTarget, setDescribeTarget] = useState<string>('InventoryBalance');

  // Search state
  const [searchQuery, setSearchQuery] = useState<string>('结存');
  const [selectedKind, setSelectedKind] = useState<'all' | SearchHit['kind']>('all');

  // Catalog state
  const [catalogFilter, setCatalogFilter] = useState<string>('');

  const executeQueryString = (rawJson: string, tenant = tenantId, restricted = allowRestricted) => {
    setClarifyNotice(null);
    try {
      const parsed = JSON.parse(rawJson) as OntologyQueryRequest;
      setParseError(null);
      const res = runQueryTool(activeRelease, parsed, {
        tenantId: tenant,
        allowRestricted: restricted,
      });
      setQueryResult(res);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'JSON 格式无效');
      setQueryResult(null);
    }
  };

  // Run initial or deep-linked query
  useEffect(() => {
    if (initialQueryRequest) {
      const formatted = JSON.stringify(initialQueryRequest.query, null, 2);
      setActiveTool('query');
      setQueryText(formatted);
      setActiveLabel(initialQueryRequest.label);
      executeQueryString(formatted, tenantId, allowRestricted);
      onClearInitialQuery();
    } else if (!queryResult) {
      executeQueryString(queryText, tenantId, allowRestricted);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQueryRequest, activeRelease.version]);

  // Re-run query smoothly when tenant or restricted capability toggles
  const handleTenantSwitch = (nextTenant: string) => {
    onTenantChange(nextTenant);
    if (activeTool === 'query' && !clarifyNotice) {
      executeQueryString(queryText, nextTenant, allowRestricted);
    }
  };

  const handleRestrictedToggle = (nextAllowed: boolean) => {
    setAllowRestricted(nextAllowed);
    if (activeTool === 'query' && !clarifyNotice) {
      executeQueryString(queryText, tenantId, nextAllowed);
    }
  };

  const handleLoadNextPage = () => {
    if (!queryResult || !queryResult.ok || !queryResult.nextCursor) return;
    try {
      const parsed = JSON.parse(queryText) as OntologyQueryRequest;
      const nextReq: OntologyQueryRequest = { ...parsed, cursor: queryResult.nextCursor };
      const formatted = JSON.stringify(nextReq, null, 2);
      setQueryText(formatted);
      executeQueryString(formatted);
    } catch {
      // ignore invalid JSON
    }
  };

  const currentAsOfEffPreset = useMemo(() => {
    try {
      const parsed = JSON.parse(queryText) as Partial<OntologyQueryRequest>;
      if (!parsed.asOfEff) return 'live';
      if (parsed.asOfEff === '2026-11-15T23:59:59.000Z') return '2026-11-15T23:59:59.000Z';
      if (parsed.asOfEff === '2026-11-20T23:59:59.000Z') return '2026-11-20T23:59:59.000Z';
      return 'custom';
    } catch {
      return 'custom';
    }
  }, [queryText]);

  const handleAsOfEffPresetChange = (value: string) => {
    if (value === 'custom') return;
    try {
      const parsed = JSON.parse(queryText) as OntologyQueryRequest;
      const nextReq: OntologyQueryRequest = { ...parsed };
      if (value === 'live') {
        delete nextReq.asOfEff;
      } else {
        nextReq.objectType = 'InventoryBalance';
        nextReq.asOfEff = value;
      }
      const formatted = JSON.stringify(nextReq, null, 2);
      setQueryText(formatted);
      executeQueryString(formatted);
    } catch {
      // ignore if editor JSON is currently malformed
    }
  };

  const describeOutput = useMemo(() => {
    if (describeLevel === 'index') return runDescribeTool(activeRelease);
    if (describeLevel === 'domain') return runDescribeTool(activeRelease, { domain: 'inventory' });
    return runDescribeTool(activeRelease, { objectType: describeTarget });
  }, [activeRelease, describeLevel, describeTarget]);

  const searchOutput = useMemo(
    () =>
      runSearchTool(
        activeRelease,
        searchQuery,
        selectedKind === 'all' ? undefined : [selectedKind]
      ),
    [activeRelease, searchQuery, selectedKind]
  );

  const catalogOutput = useMemo(
    () => runCatalogTool(activeRelease, catalogFilter),
    [activeRelease, catalogFilter]
  );

  return (
    <div className="space-y-6">
      {/* Header + Tool Switcher + RLS Context */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h1 className="text-xl font-bold text-slate-900">
              Agent 只读工具沙箱（L0 能力实测）
            </h1>
            <p className="text-sm text-slate-600">
              所有工具基于生效快照 <code className="font-mono text-slate-900">{activeRelease.version}</code>{' '}
              执行白名单校验，响应固定附带 <code className="font-mono">version</code> 与{' '}
              <code className="font-mono">asOf</code>。
            </p>
          </div>

          {/* Tool Segmented Tabs */}
          <div
            role="tablist"
            aria-label="只读工具切换"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start shrink-0 overflow-x-auto max-w-full"
          >
            {[
              { id: 'query', label: 'query 取数' },
              { id: 'describe', label: 'describe 说明' },
              { id: 'search', label: 'search 检索' },
              { id: 'catalog', label: 'catalog 血缘' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTool === t.id}
                onClick={() => setActiveTool(t.id as ToolTabId)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTool === t.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* RLS Tenant & Capability Context Bar */}
        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-slate-700 font-medium">
              <Shield className="w-4 h-4 text-slate-400" />
              <span>FORCE RLS 租户会话：</span>
              <select
                aria-label="切换租户会话"
                value={tenantId}
                onChange={(e) => handleTenantSwitch(e.target.value)}
                className="font-mono text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="tenant_acme">tenant_acme（默认测试租户）</option>
                <option value="tenant_globex">tenant_globex（跨租户隔离验证）</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allowRestricted}
                onChange={(e) => handleRestrictedToggle(e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>授出显式审计 capability（放行 sensitivity=restricted）</span>
            </label>

            {activeTool === 'query' && (
              <label className="inline-flex items-center gap-2 text-slate-700 font-medium">
                <span>历史时点复算 (asOfEff)：</span>
                <select
                  aria-label="切换历史时点复算"
                  value={currentAsOfEffPreset}
                  onChange={(e) => handleAsOfEffPresetChange(e.target.value)}
                  className="font-mono text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="live">当前结存（实时）</option>
                  <option value="2026-11-15T23:59:59.000Z">2026-11-15（调拨前 · SKU-001=60）</option>
                  <option value="2026-11-20T23:59:59.000Z">2026-11-20（出库前 · SKU-002=300）</option>
                  {currentAsOfEffPreset === 'custom' && (
                    <option value="custom">自定义 JSON 时点</option>
                  )}
                </select>
              </label>
            )}
          </div>
          <div className="font-mono text-slate-500">
            硬上限：limit ∈ [1, 200] · 标识符：^[a-z_][a-z0-9_]*$
          </div>
        </div>
      </section>

      {/* TOOL 1: QUERY */}
      {activeTool === 'query' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left column: Golden Questions & Payload Editor */}
          <div className="xl:col-span-5 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">
                  Golden 问题基线（点击一键运行）
                </h2>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {activeRelease.snapshot.questionExamples.length} 条
                </span>
              </div>
              <div className="divide-y divide-slate-200 max-h-[340px] overflow-y-auto">
                {activeRelease.snapshot.questionExamples.map((ex) => {
                  const isCurrent = activeLabel === ex.question;
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => {
                        setActiveLabel(ex.question);
                        if (ex.query) {
                          const formatted = JSON.stringify(ex.query, null, 2);
                          setQueryText(formatted);
                          executeQueryString(formatted);
                        } else {
                          setClarifyNotice({
                            question: ex.question,
                            intent: ex.intent,
                            explanation: ex.explanation,
                          });
                          setQueryResult(null);
                          setParseError(null);
                        }
                      }}
                      className={`w-full text-left px-5 py-3 transition-colors flex items-start justify-between gap-3 ${
                        isCurrent ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-medium text-slate-900">{ex.question}</div>
                        <div className="text-xs text-slate-500 flex items-center gap-2 font-mono">
                          <span
                            className={
                              ex.intent === 'answerable'
                                ? 'text-emerald-700'
                                : ex.intent === 'must_clarify'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                            }
                          >
                            {ex.intent}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{ex.objectType ?? 'domain'}</span>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="query-json-editor" className="text-sm font-semibold text-slate-900">
                  POST /api/ontology/query 请求载荷
                </label>
                <button
                  type="button"
                  onClick={() => executeQueryString(queryText)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>执行 query</span>
                </button>
              </div>
              <textarea
                id="query-json-editor"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                rows={13}
                spellCheck={false}
                className="w-full font-mono text-xs bg-slate-900 text-slate-100 rounded-lg p-3.5 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {parseError && (
                <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  JSON 解析错误：{parseError}
                </div>
              )}
            </div>
          </div>

          {/* Right column: Execution Results, Parameterized SQL & Data Grid */}
          <div className="xl:col-span-7 space-y-6">
            {clarifyNotice && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 space-y-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    {clarifyNotice.intent === 'must_clarify'
                      ? '须向用户追问（未下发 SQL）'
                      : '由本体语义与约束直接回答（无需查业务行）'}
                  </span>
                </div>
                <div className="text-sm font-medium text-slate-900">{clarifyNotice.question}</div>
                <p className="text-sm text-amber-900/90 leading-relaxed">
                  {clarifyNotice.explanation}
                </p>
                <div className="pt-2 text-xs font-mono text-amber-800">
                  version: {activeRelease.version} · 来源：describe 业务约束与域文档
                </div>
              </div>
            )}

            {queryResult && !queryResult.ok && (
              <div
                role="alert"
                className="bg-rose-50 border border-rose-200 rounded-xl p-6 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-rose-900">
                    <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                    <span>白名单校验拒绝（400 / 403）</span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-rose-800">
                    {queryResult.code}
                  </span>
                </div>
                <p className="text-sm font-medium text-rose-900">{queryResult.message}</p>
                <p className="text-sm text-rose-800/90 leading-relaxed">{queryResult.hint}</p>
                <div className="pt-2 border-t border-rose-200/80 text-xs font-mono text-rose-800">
                  version: {queryResult.version} · 未生成任何 SQL，未接触底层视图
                </div>
              </div>
            )}

            {queryResult && queryResult.ok && (
              <>
                {/* Summary + Result Table */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <h3 className="text-sm font-semibold text-slate-900">
                          查询结果（{queryResult.objectType}）
                        </h3>
                      </div>
                      <div className="text-xs font-mono text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
                        <span>objectCount: {queryResult.objectCount}</span>
                        <span aria-hidden="true">·</span>
                        <span className={queryResult.truncated ? 'text-amber-700 font-semibold' : ''}>
                          truncated: {String(queryResult.truncated)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>version: {queryResult.version}</span>
                        <span aria-hidden="true">·</span>
                        <span>asOf: {queryResult.asOf}</span>
                      </div>
                    </div>
                    {queryResult.truncated && queryResult.nextCursor && (
                      <button
                        type="button"
                        onClick={handleLoadNextPage}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap shrink-0"
                      >
                        加载下一页（nextCursor）
                      </button>
                    )}
                  </div>

                  {queryResult.asOfEffApplied && (
                    <div className="px-6 py-2.5 bg-blue-50 border-b border-blue-200 text-xs text-blue-900 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        已启用双时态历史复算下推：<code className="font-mono font-semibold">as_of_eff &lt;= {queryResult.asOfEffApplied}</code>（在数据库 CTE 层按账本聚合，绕开 200 行截断限制）。
                      </span>
                      <span className="font-mono text-blue-700">CTE Pushdown</span>
                    </div>
                  )}

                  {queryResult.truncated && (
                    <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
                      黄金规则提醒：本次返回 <code className="font-mono">truncated=true</code>（多取 limit+1 行检测到后续数据），Agent 结论必须明确声明并非全量结果。
                    </div>
                  )}

                  {queryResult.objects.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      在租户 <code className="font-mono text-slate-700">{tenantId}</code> 的 FORCE RLS 隔离视图下，未匹配到任何记录（0 行）。
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold font-mono text-slate-600">
                            {Object.keys(queryResult.objects[0]).map((col) => (
                              <th key={col} className="py-2.5 px-4 whitespace-nowrap">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {queryResult.objects.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-slate-50/70">
                              {Object.entries(row).map(([col, val]) => (
                                <td
                                  key={col}
                                  className={`py-2.5 px-4 font-mono text-xs whitespace-nowrap tabular-nums ${
                                    typeof val === 'number'
                                      ? 'text-slate-900 font-semibold'
                                      : 'text-slate-700'
                                  }`}
                                >
                                  {val === null ? 'NULL' : String(val)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Generated Parameterized SQL & RLS Audit */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      生成的参数化 SQL 与租户会话边界
                    </h3>
                    <span className="text-xs font-mono text-emerald-700">
                      {queryResult.rlsScope}
                    </span>
                  </div>
                  <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs leading-relaxed overflow-x-auto font-mono">
                    {queryResult.sql}
                  </pre>
                  <div className="text-xs font-mono text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>
                      绑定参数 ($1..${queryResult.params.length}):{' '}
                      <strong className="text-slate-900">
                        {JSON.stringify(queryResult.params)}
                      </strong>
                    </span>
                    {queryResult.nextCursor && (
                      <span>
                        nextCursor:{' '}
                        <strong className="text-blue-700">{queryResult.nextCursor}</strong>
                      </span>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TOOL 2: DESCRIBE */}
      {activeTool === 'describe' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-slate-500">披露层级：</span>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {[
                  { id: 'index', label: '① 全局索引（无参数）' },
                  { id: 'domain', label: '② 域卡片（domain=inventory）' },
                  { id: 'objectType', label: '③ 完整对象说明书' },
                ].map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setDescribeLevel(lvl.id as 'index' | 'domain' | 'objectType')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                      describeLevel === lvl.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            </div>

            {describeLevel === 'objectType' && (
              <div className="flex items-center gap-2">
                <label htmlFor="describe-target-select" className="text-xs text-slate-600">
                  objectType：
                </label>
                <select
                  id="describe-target-select"
                  value={describeTarget}
                  onChange={(e) => setDescribeTarget(e.target.value)}
                  className="font-mono text-xs bg-white border border-slate-300 rounded-md px-2.5 py-1.5 text-slate-900"
                >
                  <option value="InventoryBalance">InventoryBalance</option>
                  <option value="InventoryMovement">InventoryMovement</option>
                  <option value="Customer">Customer（测试未命中场景）</option>
                </select>
              </div>
            )}
          </div>

          <div className="text-xs font-mono text-slate-500">
            HTTP 路由映射：
            {describeLevel === 'index'
              ? ' GET /api/ontology'
              : describeLevel === 'domain'
              ? ' GET /api/ontology/inventory'
              : ` GET /api/ontology/${describeTarget}`}
          </div>

          <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs leading-relaxed overflow-x-auto max-h-[540px] font-mono">
            {JSON.stringify(describeOutput, null, 2)}
          </pre>
        </div>
      )}

      {/* TOOL 3: SEARCH */}
      {activeTool === 'search' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="检索业务词或属性描述"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="输入业务词、别名或字段（例如：结存、SKU、__EXTERNAL__、调拨、客户表）"
                className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <select
              aria-label="筛选检索目标类型"
              value={selectedKind}
              onChange={(e) => setSelectedKind(e.target.value as 'all' | SearchHit['kind'])}
              className="text-sm bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-slate-800"
            >
              <option value="all">全部类型</option>
              <option value="term">已映射词（term）</option>
              <option value="unmapped_concept">未建模概念消歧（unmapped_concept）</option>
              <option value="playbook">归因排查套路（playbook）</option>
              <option value="object_type">对象类型（object_type）</option>
              <option value="property">属性（property）</option>
              <option value="measure">指标（measure）</option>
              <option value="constraint">约束（constraint）</option>
              <option value="example">示例问题（example）</option>
            </select>
          </div>

          {/* Quick sample search triggers */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
            <span>常用验证词：</span>
            {['结存', '可售库存', '在途', '突然少了', 'SKU', '成本价', '客户表'].map((word) => (
              <button
                key={word}
                type="button"
                onClick={() => setSearchQuery(word)}
                className={`font-mono hover:underline ${
                  searchQuery === word ? 'text-blue-700 font-semibold' : 'text-slate-700'
                }`}
              >
                {word}
              </button>
            ))}
          </div>

          {/* Golden Rule Advice banner */}
          <div
            className={`p-4 rounded-lg border text-sm ${
              (searchOutput.totalHits === 0 && searchQuery.trim()) ||
              searchOutput.hasUnmappedConceptHit
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            {searchOutput.goldenRuleAdvice}
          </div>

          {searchOutput.hits.length > 0 && (
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
              {searchOutput.hits.map((hit, idx) => (
                <div
                  key={`${hit.kind}-${hit.title}-${idx}`}
                  className={`p-4 space-y-1.5 ${
                    hit.kind === 'unmapped_concept' ? 'bg-amber-50/40' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="text-sm font-semibold text-slate-900">{hit.title}</span>
                      <span
                        className={`text-xs font-mono ${
                          hit.kind === 'unmapped_concept'
                            ? 'text-amber-800 font-semibold'
                            : hit.kind === 'playbook'
                            ? 'text-blue-700 font-semibold'
                            : 'text-slate-500'
                        }`}
                      >
                        · {hit.matchedOn}
                      </span>
                    </div>
                    <span
                      className={`text-xs font-mono ${
                        hit.kind === 'unmapped_concept' ? 'text-amber-800 font-semibold' : 'text-blue-700'
                      }`}
                    >
                      {hit.target}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">{hit.subtitle}</p>
                  {hit.distinctionNote && (
                    <div className="text-xs text-rose-800 leading-relaxed pt-1">
                      <span className="font-semibold">口径警示：</span>
                      {hit.distinctionNote}
                    </div>
                  )}
                  {hit.clarificationPrompt && (
                    <div className="text-xs text-slate-700 leading-relaxed">
                      <span className="font-semibold text-slate-900">推荐追问话术：</span>
                      “{hit.clarificationPrompt}”
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TOOL 4: CATALOG */}
      {activeTool === 'catalog' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  物理 Catalog 快照（ontology.catalog_snapshots #{catalogOutput.snapshotId}）
                </h2>
                <div className="text-xs font-mono text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                  <span>captured_at: {catalogOutput.capturedAt}</span>
                  <span aria-hidden="true">·</span>
                  <span>source_hash: {catalogOutput.sourceHash}</span>
                  <span aria-hidden="true">·</span>
                  <span>schemas: {catalogOutput.schemas.join(', ')}</span>
                </div>
              </div>
              <input
                type="text"
                aria-label="按关系名筛选物理 Catalog"
                value={catalogFilter}
                onChange={(e) => setCatalogFilter(e.target.value)}
                placeholder="筛选 relation（如 inventory_balances）"
                className="text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 w-full md:w-72"
              />
            </div>
            <p className="text-xs text-slate-500">
              catalog 工具只读最近一次发布的 catalog_snapshots 快照，绝不在请求时现场扫描 pg_catalog。
            </p>
          </div>

          <div className="space-y-4">
            {catalogOutput.relations.map((rel) => (
              <div
                key={rel.relation}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-baseline justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-baseline gap-2.5 font-mono">
                      <span className="text-sm font-bold text-slate-900">{rel.relation}</span>
                      <span className="text-xs text-slate-500">{rel.kind}</span>
                      {rel.securityInvoker && (
                        <span className="text-xs text-emerald-700">· security_invoker=true</span>
                      )}
                      {rel.rlsForced && (
                        <span className="text-xs text-blue-700">· FORCE RLS</span>
                      )}
                    </div>
                    <p className="text-sm text-slate-600">{rel.comment}</p>
                  </div>
                  <div className="text-xs font-mono text-slate-500 tabular-nums">
                    估算行数：{rel.rowCount}
                    {rel.upstreamLineage.length > 0 && (
                      <div className="mt-0.5 text-slate-600">
                        血缘：{rel.upstreamLineage.join(' ← ')}
                      </div>
                    )}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                        <th className="py-2.5 px-5">物理列名</th>
                        <th className="py-2.5 px-5">数据类型</th>
                        <th className="py-2.5 px-5">约束</th>
                        <th className="py-2.5 px-5">PostgreSQL COMMENT</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {rel.columns.map((c) => (
                        <tr key={c.columnName} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-5 font-mono font-semibold text-slate-900">
                            {c.columnName}
                          </td>
                          <td className="py-2.5 px-5 font-mono text-slate-700">{c.dataType}</td>
                          <td className="py-2.5 px-5 font-mono text-slate-500">
                            {[c.isPrimaryKey ? 'PK' : null, c.isNullable ? 'NULL' : 'NOT NULL']
                              .filter(Boolean)
                              .join(' · ')}
                          </td>
                          <td className="py-2.5 px-5 text-slate-700">{c.comment}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
