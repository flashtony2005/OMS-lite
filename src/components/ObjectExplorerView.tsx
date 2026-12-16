import { useMemo, useState } from 'react';
import { ArrowRight, Code2, Copy, Check } from 'lucide-react';
import { runDescribeTool } from '../ontology/engine';
import type { OntologyQueryRequest, OntologyRelease } from '../ontology/types';

interface ObjectExplorerViewProps {
  activeRelease: OntologyRelease;
  selectedObjectType: string;
  onSelectObjectType: (apiName: string) => void;
  onRunQueryInSandbox: (query: OntologyQueryRequest, label: string) => void;
}

type DetailTab =
  | 'properties'
  | 'links_measures'
  | 'constraints_terms'
  | 'playbooks'
  | 'examples'
  | 'raw_json';

export function ObjectExplorerView({
  activeRelease,
  selectedObjectType,
  onSelectObjectType,
  onRunQueryInSandbox,
}: ObjectExplorerViewProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('properties');
  const [copiedJson, setCopiedJson] = useState(false);

  const { snapshot, version } = activeRelease;
  const currentObj =
    snapshot.objectTypes.find((o) => o.apiName === selectedObjectType) ??
    snapshot.objectTypes[0];

  const properties = useMemo(
    () =>
      snapshot.properties
        .filter((p) => p.objectType === currentObj.apiName)
        .sort((a, b) => a.ordinal - b.ordinal),
    [snapshot.properties, currentObj.apiName]
  );

  const links = useMemo(
    () =>
      snapshot.linkTypes.filter(
        (l) =>
          l.sourceObjectType === currentObj.apiName ||
          l.targetObjectType === currentObj.apiName
      ),
    [snapshot.linkTypes, currentObj.apiName]
  );

  const measures = useMemo(
    () => snapshot.measures.filter((m) => m.objectType === currentObj.apiName),
    [snapshot.measures, currentObj.apiName]
  );

  const constraints = useMemo(
    () =>
      snapshot.constraints.filter(
        (c) => !c.objectType || c.objectType === currentObj.apiName
      ),
    [snapshot.constraints, currentObj.apiName]
  );

  const mappedTerms = useMemo(
    () =>
      snapshot.terms.filter(
        (t) =>
          t.bindingStatus === 'mapped' &&
          t.bindings.some(
            (b) =>
              b.targetApiName === currentObj.apiName ||
              b.targetObjectType === currentObj.apiName
          )
      ),
    [snapshot.terms, currentObj.apiName]
  );

  const unmappedTerms = useMemo(
    () => snapshot.terms.filter((t) => t.bindingStatus === 'unmapped_concept'),
    [snapshot.terms]
  );

  const playbooks = useMemo(
    () => snapshot.playbooks.filter((pb) => pb.objectTypes.includes(currentObj.apiName)),
    [snapshot.playbooks, currentObj.apiName]
  );

  const actionTypes = snapshot.actionTypes;

  const examples = useMemo(
    () =>
      snapshot.questionExamples.filter(
        (ex) => !ex.objectType || ex.objectType === currentObj.apiName
      ),
    [snapshot.questionExamples, currentObj.apiName]
  );

  const describeJson = useMemo(
    () => JSON.stringify(runDescribeTool(activeRelease, { objectType: currentObj.apiName }), null, 2),
    [activeRelease, currentObj.apiName]
  );

  const handleCopyJson = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(describeJson).catch(() => {});
    }
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Level 1 & 2: Domain header + ObjectType switcher */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 font-mono">
              <span>domain: inventory</span>
              <span aria-hidden="true">/</span>
              <span>{snapshot.domains[0]?.docPath}</span>
              <span aria-hidden="true">/</span>
              <span>version: {version}</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              对象与语义说明书（describe 渐进式披露）
            </h1>
            <p className="text-sm text-slate-600">
              {snapshot.domains[0]?.description}
            </p>
          </div>
        </div>

        {/* Interactive ObjectType selector cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {snapshot.objectTypes.map((ot) => {
            const isSelected = ot.apiName === currentObj.apiName;
            const propCount = snapshot.properties.filter((p) => p.objectType === ot.apiName).length;
            return (
              <button
                key={ot.apiName}
                type="button"
                onClick={() => onSelectObjectType(ot.apiName)}
                className={`text-left p-5 rounded-xl border transition-colors ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/40'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2.5 min-w-0">
                    <span className="font-mono text-base font-semibold text-slate-900">
                      {ot.apiName}
                    </span>
                    <span className="text-sm text-slate-600 truncate">{ot.displayName}</span>
                  </div>
                  <span
                    className={`text-xs font-medium whitespace-nowrap ${
                      ot.status === 'active'
                        ? 'text-emerald-700'
                        : ot.status === 'experimental'
                        ? 'text-amber-700'
                        : 'text-slate-500'
                    }`}
                  >
                    {ot.status}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{ot.description}</p>
                <div className="mt-3 pt-3 border-t border-slate-200/80 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-slate-500 tabular-nums">
                  <span>{ot.sourceRelation}</span>
                  <span aria-hidden="true">·</span>
                  <span>PK ({ot.primaryKey.join(', ')})</span>
                  <span aria-hidden="true">·</span>
                  <span>{propCount} 属性</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* TBox Relationship & Physical Lineage Diagram (Clean inline SVG) */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            TBox 对象关联与视图血缘拓扑
          </h2>
          <span className="text-xs text-slate-500">
            共享属性关联（join_mode = shared_property），底层视图 security_invoker + FORCE RLS
          </span>
        </div>
        <div className="overflow-x-auto">
          <svg
            viewBox="0 0 1020 220"
            className="w-full min-w-[760px] h-auto"
            role="img"
            aria-label="InventoryBalance 与 InventoryMovement 关系及物理血缘拓扑图"
          >
            <defs>
              <marker
                id="arrow-slate"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
              </marker>
              <marker
                id="arrow-blue"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb" />
              </marker>
            </defs>

            {/* Ledger base */}
            <rect x="12" y="76" width="218" height="68" rx="8" fill="#f8fafc" stroke="#cbd5e1" />
            <text x="26" y="100" fontSize="11" fill="#64748b" fontFamily="DM Sans, sans-serif">
              唯一写真相账本 · FORCE RLS
            </text>
            <text x="26" y="122" fontSize="12.5" fontWeight="600" fill="#0f172a" fontFamily="JetBrains Mono, monospace">
              erp.inventory_postings
            </text>

            {/* Intermediate view */}
            <rect x="272" y="24" width="256" height="58" rx="8" fill="#f8fafc" stroke="#cbd5e1" />
            <text x="286" y="45" fontSize="11" fill="#64748b" fontFamily="DM Sans, sans-serif">
              中间汇总视图（含 __EXTERNAL__）
            </text>
            <text x="286" y="65" fontSize="12" fontWeight="600" fill="#334155" fontFamily="JetBrains Mono, monospace">
              erp.stock_quantities_current
            </text>

            {/* InventoryBalance Node */}
            <rect
              x="576"
              y="18"
              width="270"
              height="70"
              rx="8"
              fill={currentObj.apiName === 'InventoryBalance' ? '#eff6ff' : '#ffffff'}
              stroke={currentObj.apiName === 'InventoryBalance' ? '#2563eb' : '#cbd5e1'}
              strokeWidth={currentObj.apiName === 'InventoryBalance' ? '1.75' : '1'}
            />
            <text x="592" y="40" fontSize="13" fontWeight="700" fill="#0f172a" fontFamily="JetBrains Mono, monospace">
              InventoryBalance
            </text>
            <text x="774" y="40" fontSize="11" fill="#15803d" fontFamily="JetBrains Mono, monospace">
              4 cols
            </text>
            <text x="592" y="59" fontSize="11.5" fill="#475569" fontFamily="JetBrains Mono, monospace">
              analytics.inventory_balances
            </text>
            <text x="592" y="76" fontSize="10.5" fill="#64748b" fontFamily="DM Sans, sans-serif">
              PK: stock_key, warehouse_id, unit
            </text>

            {/* InventoryMovement Node */}
            <rect
              x="576"
              y="128"
              width="270"
              height="70"
              rx="8"
              fill={currentObj.apiName === 'InventoryMovement' ? '#eff6ff' : '#ffffff'}
              stroke={currentObj.apiName === 'InventoryMovement' ? '#2563eb' : '#cbd5e1'}
              strokeWidth={currentObj.apiName === 'InventoryMovement' ? '1.75' : '1'}
            />
            <text x="592" y="150" fontSize="13" fontWeight="700" fill="#0f172a" fontFamily="JetBrains Mono, monospace">
              InventoryMovement
            </text>
            <text x="770" y="150" fontSize="11" fill="#15803d" fontFamily="JetBrains Mono, monospace">
              13 cols
            </text>
            <text x="592" y="169" fontSize="11.5" fill="#475569" fontFamily="JetBrains Mono, monospace">
              analytics.inventory_movements
            </text>
            <text x="592" y="186" fontSize="10.5" fill="#64748b" fontFamily="DM Sans, sans-serif">
              PK: posting_id · 双时态 as_of_eff
            </text>

            {/* Lineage arrows */}
            <path
              d="M 230 96 C 252 96, 250 53, 269 53"
              fill="none"
              stroke="#64748b"
              strokeWidth="1.25"
              markerEnd="url(#arrow-slate)"
            />
            <path
              d="M 528 53 L 572 53"
              fill="none"
              stroke="#64748b"
              strokeWidth="1.25"
              markerEnd="url(#arrow-slate)"
            />
            <path
              d="M 230 124 C 310 124, 390 163, 572 163"
              fill="none"
              stroke="#64748b"
              strokeWidth="1.25"
              markerEnd="url(#arrow-slate)"
            />

            {/* Link arrow between Balance and Movement */}
            <path
              d="M 711 88 L 711 126"
              fill="none"
              stroke="#2563eb"
              strokeWidth="1.5"
              markerEnd="url(#arrow-blue)"
              markerStart="url(#arrow-blue)"
            />
            <text x="722" y="111" fontSize="10.5" fill="#1d4ed8" fontFamily="JetBrains Mono, monospace">
              movements_of_balance (1:N)
            </text>

            {/* Self-links on right */}
            <path
              d="M 846 40 C 895 40, 895 68, 848 68"
              fill="none"
              stroke="#2563eb"
              strokeWidth="1.25"
              markerEnd="url(#arrow-blue)"
            />
            <text x="892" y="57" fontSize="11" fill="#1d4ed8" fontFamily="JetBrains Mono, monospace">
              units_of_stock
            </text>

            <path
              d="M 846 150 C 895 150, 895 178, 848 178"
              fill="none"
              stroke="#2563eb"
              strokeWidth="1.25"
              markerEnd="url(#arrow-blue)"
            />
            <text x="892" y="167" fontSize="11" fill="#1d4ed8" fontFamily="JetBrains Mono, monospace">
              sibling_legs
            </text>
          </svg>
        </div>
      </section>

      {/* Level 3: Full Object Type Spec Tabs */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col gap-3.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-lg font-bold text-slate-900">
                {currentObj.apiName}
              </h2>
              <span className="text-sm text-slate-500">· {currentObj.displayName}</span>
              <span className="text-xs font-mono text-slate-500">
                · 粒度：{currentObj.granularity}
              </span>
            </div>
            <div className="text-xs text-slate-500 font-mono">
              capability 提示：{currentObj.readCapability} · 血缘：{currentObj.lineage.join(' ← ')}
            </div>
          </div>

          <div
            role="tablist"
            aria-label="对象说明书视图切换"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start overflow-x-auto max-w-full"
          >
            {[
              { id: 'properties', label: `属性 (${properties.length})` },
              { id: 'links_measures', label: `关系与指标 (${links.length + measures.length})` },
              {
                id: 'constraints_terms',
                label: `约束与词表 (${constraints.length + mappedTerms.length + unmappedTerms.length})`,
              },
              { id: 'playbooks', label: `归因套路 (${playbooks.length})` },
              { id: 'examples', label: `示例问题 (${examples.length})` },
              { id: 'raw_json', label: 'describe JSON' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id as DetailTab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab 1: Properties */}
        {activeTab === 'properties' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 w-12 text-right">#</th>
                  <th className="py-3 px-4">属性名 / 显示名</th>
                  <th className="py-3 px-4">类型 / 角色</th>
                  <th className="py-3 px-4">白名单能力</th>
                  <th className="py-3 px-4">敏感级</th>
                  <th className="py-3 px-4">语义说明</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {properties.map((p) => (
                  <tr key={p.apiName} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-400 tabular-nums">
                      {p.ordinal}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono text-sm font-semibold text-slate-900">
                        {p.apiName}
                        {p.primaryKeyOrdinal ? (
                          <span className="ml-2 text-xs font-mono text-blue-700 font-medium">
                            PK#{p.primaryKeyOrdinal}
                          </span>
                        ) : null}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">{p.displayName}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-700">
                      <div>{p.dataType}{p.isNullable ? ' (nullable)' : ''}</div>
                      <div className="text-slate-500 mt-0.5">
                        {p.semanticRole}{p.unit ? ` · ${p.unit}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs font-mono text-slate-600">
                      {[
                        p.isFilterable ? 'filter' : null,
                        p.isGroupable ? 'group' : null,
                        p.isAggregatable ? 'agg' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs font-mono">
                      <span
                        className={
                          p.sensitivity === 'restricted'
                            ? 'text-rose-700 font-semibold'
                            : p.sensitivity === 'public'
                            ? 'text-emerald-700'
                            : 'text-slate-600'
                        }
                      >
                        {p.sensitivity}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-700 leading-relaxed min-w-[260px]">
                      {p.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Links & Measures */}
        {activeTab === 'links_measures' && (
          <div className="p-6 space-y-8">
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                关系类型（Link Types · 共享属性关联）
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4">关系名</th>
                      <th className="py-2.5 px-4">方向与基数</th>
                      <th className="py-2.5 px-4">共享连接属性</th>
                      <th className="py-2.5 px-4">说明</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {links.map((l) => (
                      <tr key={l.apiName} className="align-top hover:bg-slate-50/70">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono text-xs font-semibold text-slate-900">
                            {l.apiName}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">{l.displayName}</div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-700">
                          <div>
                            {l.sourceObjectType} → {l.targetObjectType}
                          </div>
                          <div className="text-slate-500 mt-0.5">{l.cardinality}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-blue-700 whitespace-nowrap">
                          ({l.sourceProperties.join(', ')}) = ({l.targetProperties.join(', ')})
                        </td>
                        <td className="py-3 px-4 text-slate-700 leading-relaxed">{l.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                指标/度量配方（Measures · 白名单聚合，不抄公式）
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-2.5 px-4">指标名</th>
                      <th className="py-2.5 px-4">聚合配方</th>
                      <th className="py-2.5 px-4">分组维度</th>
                      <th className="py-2.5 px-4">说明</th>
                      <th className="py-2.5 px-4 text-right">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {measures.map((m) => (
                      <tr key={m.apiName} className="align-top hover:bg-slate-50/70">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono text-xs font-semibold text-slate-900">
                            {m.apiName}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">{m.displayName}</div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-800">
                          {m.aggregation}({m.measureProperty ?? '*'})
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono text-xs text-slate-600">
                          {m.groupBy.join(', ') || '—'}
                        </td>
                        <td className="py-3 px-4 text-slate-700">{m.description}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              onRunQueryInSandbox(
                                {
                                  objectType: m.objectType,
                                  filter: m.filter,
                                  groupBy: m.groupBy,
                                  aggregate: [
                                    {
                                      op: m.aggregation,
                                      property: m.measureProperty,
                                      as: m.apiName,
                                    },
                                  ],
                                  limit: 50,
                                },
                                `执行指标配方：${m.displayName}`
                              )
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900"
                          >
                            <span>在工具台运行</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Constraints, Action Preconditions & Terms (Mapped + Unmapped Disambiguation) */}
        {activeTab === 'constraints_terms' && (
          <div className="p-6 space-y-8">
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                业务约束与不变量（Constraints · 含动作守卫与补救建议）
              </h3>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {constraints.map((c) => (
                  <div key={c.apiName} className="p-4 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                          <span className="font-semibold text-slate-900">{c.apiName}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-blue-700">{c.kind}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">{c.enforcement}</span>
                          {c.appliesToActions && c.appliesToActions.length > 0 && (
                            <>
                              <span className="text-slate-400">·</span>
                              <span className="text-amber-700">
                                守卫动作：{c.appliesToActions.join(', ')}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-sm text-slate-700">{c.description}</p>
                      </div>
                      <div className="text-xs font-mono text-slate-500 sm:text-right shrink-0">
                        enforced_by: {c.enforcedBy}
                      </div>
                    </div>
                    {c.remediationHint && (
                      <div className="text-xs text-slate-600 pt-1.5 border-t border-slate-100">
                        <span className="font-semibold text-slate-700">Agent 合规建议：</span>
                        {c.remediationHint}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {actionTypes.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    动作前置守卫声明（Action Types · 只读外壳）
                  </h3>
                  <span className="text-xs text-slate-500">
                    不开放写执行，仅帮助 Agent 预判业务操作是否满足前置守卫
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {actionTypes.map((act) => (
                    <div
                      key={act.apiName}
                      className="border border-slate-200 rounded-lg p-4 bg-slate-50/50 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="font-mono text-sm font-semibold text-slate-900">
                          {act.apiName}
                        </div>
                        <span className="font-mono text-xs text-blue-700">{act.commandName}</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{act.description}</p>
                      <div className="text-xs space-y-1 pt-2 border-t border-slate-200/80">
                        <div className="font-mono text-slate-700">
                          <span className="text-slate-500">前置约束：</span>
                          {act.preconditionConstraints.join(' · ')}
                        </div>
                        <div className="text-slate-700">
                          <span className="text-slate-500">账本效果：</span>
                          {act.effectsSummary}
                        </div>
                        <div className="font-mono text-slate-500">
                          幂等键：{act.idempotencyKey}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                已映射业务词表（Terms · binding_status = mapped）
              </h3>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {mappedTerms.map((t) => (
                  <div key={t.term} className="p-4 space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-sm font-semibold text-slate-900">{t.term}</span>
                        <span className="text-xs text-slate-500">
                          别名：{t.aliases.join(' / ')}
                        </span>
                      </div>
                      <span className="font-mono text-xs text-blue-700">
                        {t.bindings
                          .map((b) =>
                            b.targetObjectType
                              ? `${b.targetObjectType}.${b.targetApiName}`
                              : `${b.targetKind}:${b.targetApiName}`
                          )
                          .join(', ')}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600">{t.definition}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  未建模概念边界与消歧（Terms · binding_status = unmapped_concept）
                </h3>
                <span className="text-xs text-amber-800">
                  命中以下概念时严禁直接等同于 on_hand，必须先解释口径差异并追问
                </span>
              </div>
              <div className="divide-y divide-amber-200/80 border border-amber-200 rounded-lg bg-amber-50/40">
                {unmappedTerms.map((t) => (
                  <div key={t.term} className="p-4 space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-sm font-semibold text-slate-900">{t.term}</span>
                        <span className="text-xs text-slate-500">
                          别名：{t.aliases.join(' / ')}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-semibold text-amber-800">
                        unmapped_concept
                      </span>
                    </div>
                    <p className="text-sm text-slate-700">{t.definition}</p>
                    {t.distinctionNote && (
                      <div className="text-xs text-rose-800 leading-relaxed">
                        <span className="font-semibold">口径警示：</span>
                        {t.distinctionNote}
                      </div>
                    )}
                    {t.clarificationPrompt && (
                      <div className="text-xs text-slate-700 leading-relaxed">
                        <span className="font-semibold text-slate-900">推荐追问话术：</span>
                        “{t.clarificationPrompt}”
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: Diagnostic Playbooks (Multi-Step Business Attribution) */}
        {activeTab === 'playbooks' && (
          <div className="p-6 space-y-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-slate-600">
                版本化多步排查套路存储于 <code className="font-mono text-slate-900">ontology.diagnostic_playbooks</code>，帮助 Agent 面对“为什么少了”“历史某天是多少”“能不能调拨”等复杂问题时按步骤串联取数。
              </p>
              <span className="text-xs font-mono text-slate-500">
                共 {playbooks.length} 套关联套路
              </span>
            </div>

            <div className="space-y-5">
              {playbooks.map((pb) => (
                <article
                  key={pb.apiName}
                  className="border border-slate-200 rounded-xl overflow-hidden"
                >
                  <div className="px-5 py-4 bg-slate-50/70 border-b border-slate-200 space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <h3 className="text-base font-semibold text-slate-900">{pb.title}</h3>
                        <span className="font-mono text-xs text-blue-700">{pb.apiName}</span>
                      </div>
                      <span className="font-mono text-xs text-slate-500">
                        涉及对象：{pb.objectTypes.join(' + ')}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-slate-800">
                      触发问题：“{pb.triggerQuestion}”
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{pb.businessContext}</p>
                  </div>

                  <div className="divide-y divide-slate-200">
                    {pb.steps.map((st) => (
                      <div
                        key={st.stepNo}
                        className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/50"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                            <span className="font-semibold text-blue-700">
                              STEP 0{st.stepNo}
                            </span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="text-slate-600">tool: {st.tool}</span>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="font-sans text-sm font-semibold text-slate-900">
                              {st.title}
                            </span>
                          </div>
                          <p className="text-sm text-slate-700">{st.actionSummary}</p>
                          <p className="text-xs text-slate-500">
                            核查信号：{st.signalToCheck}
                          </p>
                        </div>

                        {st.sampleQuery && (
                          <button
                            type="button"
                            onClick={() =>
                              onRunQueryInSandbox(
                                st.sampleQuery!,
                                `${pb.title} · Step ${st.stepNo}：${st.title}`
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start lg:self-center"
                          >
                            <span>在工具台执行此步</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-700">
                    <span className="font-semibold text-slate-900">汇报收口规则：</span>
                    {pb.conclusionRule}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* Tab 4: Question Examples */}
        {activeTab === 'examples' && (
          <div className="divide-y divide-slate-200">
            {examples.map((ex) => (
              <div
                key={ex.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <span className="text-slate-500">{ex.id}</span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span
                      className={`font-semibold ${
                        ex.intent === 'answerable'
                          ? 'text-emerald-700'
                          : ex.intent === 'must_clarify'
                          ? 'text-amber-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {ex.intent}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">{ex.question}</div>
                  <p className="text-sm text-slate-600">{ex.explanation}</p>
                </div>
                {ex.query && (
                  <button
                    type="button"
                    onClick={() => onRunQueryInSandbox(ex.query!, ex.question)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start lg:self-center"
                  >
                    <span>在 query 沙箱运行</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Tab 5: Raw describe() JSON */}
        {activeTab === 'raw_json' && (
          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs font-mono text-slate-600">
                <Code2 className="w-4 h-4 text-slate-500" />
                <span>GET /api/ontology/{currentObj.apiName} · describe(&apos;{currentObj.apiName}&apos;)</span>
              </div>
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
              >
                {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedJson ? '已复制' : '复制 JSON'}</span>
              </button>
            </div>
            <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs leading-relaxed overflow-x-auto max-h-[540px] font-mono">
              {describeJson}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
