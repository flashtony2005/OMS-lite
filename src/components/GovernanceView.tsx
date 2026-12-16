import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GitCommitHorizontal,
  RotateCcw,
  Upload,
} from 'lucide-react';
import {
  checkAuthoringDrift,
  validateAuthoringForPublish,
} from '../ontology/engine';
import type {
  AuthoringState,
  OntologyProposal,
  OntologyRelease,
  ProposalStatus,
  ReleaseStatus,
} from '../ontology/types';

interface GovernanceViewProps {
  releases: OntologyRelease[];
  activeVersion: string;
  authoring: AuthoringState;
  proposals: OntologyProposal[];
  onUpdateAuthoring: (next: AuthoringState) => void;
  onPublish: (notes: string) => { ok: boolean; message: string };
  onRollback: (targetVersion: string) => void;
  onReviewProposal: (id: number, status: ProposalStatus, note: string) => void;
  onResetDemo: () => void;
}

const LIFECYCLE_STEPS = [
  { name: 'Discover', desc: '物理扫描' },
  { name: 'Propose', desc: '候选提案' },
  { name: 'Review', desc: '人审通过' },
  { name: 'Author', desc: 'git 声明' },
  { name: 'Publish', desc: '快照发布' },
  { name: 'Serve', desc: '只读服务' },
  { name: 'Verify', desc: '漂移+golden' },
  { name: 'Rollback', desc: '指针回滚' },
];

export function GovernanceView({
  releases,
  activeVersion,
  authoring,
  proposals,
  onUpdateAuthoring,
  onPublish,
  onRollback,
  onReviewProposal,
  onResetDemo,
}: GovernanceViewProps) {
  const [releaseNotes, setReleaseNotes] = useState<string>('');
  const [publishFeedback, setPublishFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [expandedRelease, setExpandedRelease] = useState<string>(activeVersion);
  const [proposalFilter, setProposalFilter] = useState<'all' | ProposalStatus>('all');
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});

  const activeRelease =
    releases.find((r) => r.version === activeVersion) ?? releases[0];

  const drift = useMemo(
    () => checkAuthoringDrift(authoring, activeRelease),
    [authoring, activeRelease]
  );

  const validation = useMemo(
    () => validateAuthoringForPublish(authoring),
    [authoring]
  );

  const filteredProposals = useMemo(
    () =>
      proposals.filter((p) =>
        proposalFilter === 'all' ? true : p.status === proposalFilter
      ),
    [proposals, proposalFilter]
  );

  const handlePublishClick = () => {
    const res = onPublish(releaseNotes);
    setPublishFeedback(res);
    if (res.ok) {
      setReleaseNotes('');
    }
  };

  return (
    <div className="space-y-8">
      {/* Lifecycle Pipeline Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              发布生命周期、漂移门禁与提案台账
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              禁止手写 SQL 修改 ontology.*；唯一写入口为{' '}
              <code className="font-mono text-slate-900">scripts/publish-ontology.ts</code>
              ，CI 重算作者态哈希与生效指针比对，不等则直接红灯。
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onResetDemo();
              setPublishFeedback(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>重置 M2 初始快照</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 pt-2">
          {LIFECYCLE_STEPS.map((step, i) => (
            <div
              key={step.name}
              className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg"
            >
              <div className="text-[11px] font-mono text-slate-400">0{i + 1}</div>
              <div className="text-xs font-semibold font-mono text-slate-900 mt-0.5">
                {step.name}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">{step.desc}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Authoring Simulator + Drift Gate */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              模拟 git 作者态编辑（触发漂移检测与新版本发布）
            </h2>
            <span className="text-xs font-mono text-slate-500">
              修改后观察右侧 CI 漂移门禁变化
            </span>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="authoring-balance-status"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  InventoryBalance 状态（src/ontology/domains/inventory.ts）
                </label>
                <select
                  id="authoring-balance-status"
                  value={authoring.inventoryBalanceStatus}
                  onChange={(e) =>
                    onUpdateAuthoring({
                      ...authoring,
                      inventoryBalanceStatus: e.target.value as ReleaseStatus,
                    })
                  }
                  className="w-full text-sm font-mono bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900"
                >
                  <option value="active">active</option>
                  <option value="experimental">experimental</option>
                  <option value="deprecated">deprecated（弃用过渡）</option>
                </select>
              </div>

              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={authoring.includeActionShell}
                    onChange={(e) =>
                      onUpdateAuthoring({
                        ...authoring,
                        includeActionShell: e.target.checked,
                      })
                    }
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>启用 M5 可选 ActionType 只读声明外壳</span>
                </label>
              </div>
            </div>

            <div>
              <label
                htmlFor="authoring-balance-desc"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                InventoryBalance.description（对象语义描述）
              </label>
              <input
                id="authoring-balance-desc"
                type="text"
                value={authoring.inventoryBalanceDescription}
                onChange={(e) =>
                  onUpdateAuthoring({
                    ...authoring,
                    inventoryBalanceDescription: e.target.value,
                  })
                }
                className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label
                htmlFor="authoring-doc-content"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                域业务文档（docs/domains/inventory.md · 改动立即影响 docsHash）
              </label>
              <textarea
                id="authoring-doc-content"
                rows={5}
                value={authoring.docContent}
                onChange={(e) =>
                  onUpdateAuthoring({
                    ...authoring,
                    docContent: e.target.value,
                  })
                }
                className="w-full text-xs font-mono bg-white border border-slate-300 rounded-lg p-3 text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label
                htmlFor="authoring-view-ddl"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                来源视图 DDL 闭包（migrations/*.sql · 删去 security_invoker 将被发布校验拦截）
              </label>
              <textarea
                id="authoring-view-ddl"
                rows={5}
                spellCheck={false}
                value={authoring.viewDdlSql}
                onChange={(e) =>
                  onUpdateAuthoring({
                    ...authoring,
                    viewDdlSql: e.target.value,
                  })
                }
                className="w-full text-xs font-mono bg-slate-900 text-slate-100 rounded-lg p-3 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>

        {/* Right Column: Drift Gate & Publish Validator */}
        <div className="xl:col-span-5 space-y-5">
          <div
            className={`border rounded-xl p-6 space-y-4 ${
              drift.hasDrift
                ? 'bg-rose-50/70 border-rose-200'
                : 'bg-emerald-50/50 border-emerald-200'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                {drift.hasDrift ? (
                  <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                )}
                <h2
                  className={`text-base font-semibold ${
                    drift.hasDrift ? 'text-rose-900' : 'text-emerald-900'
                  }`}
                >
                  {drift.hasDrift
                    ? 'CI 漂移门禁：红灯（存在未发布改动）'
                    : 'CI 漂移门禁：绿灯（git 与快照一致）'}
                </h2>
              </div>
            </div>

            <div className="space-y-2 text-xs font-mono">
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">v_active_release.version</span>
                <span className="font-semibold text-slate-900">{drift.activeVersion}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">当前 git 产物重算哈希</span>
                <span
                  className={`font-semibold ${
                    drift.hasDrift ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {drift.hasDrift ? drift.computedVersion : drift.activeVersion}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200/80 space-y-1 text-[11px]">
                {(['viewDdlHash', 'declarationsHash', 'docsHash'] as const).map((key) => {
                  const changed = drift.driftedInputs.includes(key);
                  return (
                    <div key={key} className="flex justify-between gap-2">
                      <span className="text-slate-600">{key}</span>
                      <span className={changed ? 'text-rose-700 font-semibold' : 'text-slate-700'}>
                        {drift.computedInputs[key]} {changed ? '(已漂移)' : '(一致)'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              publish-ontology.ts 发布前校验（5 项门禁）
            </h3>
            <ul className="divide-y divide-slate-200 text-xs">
              {validation.checks.map((c) => (
                <li key={c.rule} className="py-2.5 first:pt-0 last:pb-0 space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{c.rule}</span>
                    <span
                      className={
                        c.severity === 'pass'
                          ? 'font-mono text-emerald-700 font-medium'
                          : 'font-mono text-rose-700 font-semibold'
                      }
                    >
                      {c.severity === 'pass' ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">{c.detail}</p>
                </li>
              ))}
            </ul>

            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div>
                <label
                  htmlFor="publish-notes-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  发布说明（写入 ontology.releases.notes）
                </label>
                <input
                  id="publish-notes-input"
                  type="text"
                  value={releaseNotes}
                  onChange={(e) => setReleaseNotes(e.target.value)}
                  placeholder="例如：更新库存域口径文档并同步发布快照"
                  className="w-full text-sm bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900"
                />
              </div>

              <button
                type="button"
                onClick={handlePublishClick}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
              >
                <Upload className="w-4 h-4" />
                <span>校验并发布不可变快照</span>
              </button>

              {publishFeedback && (
                <div
                  role="status"
                  className={`p-3 rounded-lg border text-xs leading-relaxed ${
                    publishFeedback.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  {publishFeedback.message}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Immutable Release History + Diff + Rollback */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              不可变发布快照历史（ontology.releases &amp; release_changes）
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              回滚只更新 release_pointers.active 指针，历史快照行永不修改或删除
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            共 {releases.length} 个快照版本
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {releases.map((rel) => {
            const isActive = rel.version === activeVersion;
            const isExpanded = expandedRelease === rel.version;
            return (
              <div key={rel.version} className="p-6 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5 font-mono">
                      <GitCommitHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="text-sm font-bold text-slate-900">{rel.version}</span>
                      {isActive && (
                        <span className="text-xs font-semibold text-blue-700">
                          · active 当前生效
                        </span>
                      )}
                      {rel.previousVersion && (
                        <span className="text-xs text-slate-500">
                          ← {rel.previousVersion}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-slate-700">{rel.notes}</p>
                    <div className="text-xs font-mono text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>released_at: {rel.releasedAt.slice(0, 19).replace('T', ' ')}Z</span>
                      <span aria-hidden="true">·</span>
                      <span>viewDdl: {rel.inputs.viewDdlHash}</span>
                      <span aria-hidden="true">·</span>
                      <span>decl: {rel.inputs.declarationsHash}</span>
                      <span aria-hidden="true">·</span>
                      <span>docs: {rel.inputs.docsHash}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedRelease(isExpanded ? '' : rel.version)
                      }
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
                    >
                      {isExpanded ? '收起变更 diff' : `查看变更 (${rel.changes.length})`}
                    </button>
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => {
                          onRollback(rel.version);
                          setPublishFeedback({
                            ok: true,
                            message: `已将 release_pointers.active 指针回滚至 ${rel.version}（历史快照零变更）。`,
                          });
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md whitespace-nowrap"
                      >
                        切指针回滚到此版本
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    {rel.changes.length === 0 ? (
                      <div className="text-xs text-slate-500">该版本无资源变更记录。</div>
                    ) : (
                      <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-slate-50/50">
                        {rel.changes.map((chg) => (
                          <div key={chg.seq} className="px-4 py-3 text-xs space-y-1">
                            <div className="flex flex-wrap items-center gap-2 font-mono">
                              <span
                                className={`font-semibold ${
                                  chg.changeKind === 'added'
                                    ? 'text-emerald-700'
                                    : chg.changeKind === 'removed'
                                    ? 'text-rose-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                [{chg.changeKind}]
                              </span>
                              <span className="text-slate-500">{chg.resourceKind}</span>
                              <span className="font-semibold text-slate-900">
                                {chg.resourceRef}
                              </span>
                            </div>
                            <div className="text-slate-700">{chg.summary}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Offline Proposals Review Queue */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              离线候选提案台账（ontology.proposals）
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              仅用于人工评审留痕，绝不直接进入 describe / query 运行时；通过后由工程师经 git PR 落地作者态
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'candidate', label: '待评审' },
                { id: 'accepted', label: '已接受' },
                { id: 'rejected', label: '已拒绝' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setProposalFilter(f.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  proposalFilter === f.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {filteredProposals.map((prop) => (
            <div key={prop.id} className="p-6 space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="font-mono text-xs text-slate-400">#{prop.id}</span>
                  <span className="text-sm font-semibold text-slate-900">{prop.title}</span>
                </div>
                <span
                  className={`font-mono text-xs font-semibold ${
                    prop.status === 'candidate'
                      ? 'text-amber-700'
                      : prop.status === 'accepted'
                      ? 'text-emerald-700'
                      : 'text-rose-700'
                  }`}
                >
                  {prop.status} · {prop.source}
                </span>
              </div>

              <div className="text-xs text-slate-600 leading-relaxed">
                <span className="font-semibold text-slate-700">证据来源：</span>
                {prop.evidence.observation}
                {prop.evidence.sourceFile && (
                  <span className="font-mono text-slate-500 ml-2">
                    ({prop.evidence.sourceFile}
                    {prop.evidence.lineRef ? `:${prop.evidence.lineRef}` : ''})
                  </span>
                )}
                {prop.evidence.relation && (
                  <span className="font-mono text-slate-500 ml-2">
                    ({prop.evidence.relation})
                  </span>
                )}
              </div>

              <pre className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-700 overflow-x-auto">
                {JSON.stringify(prop.payload, null, 2)}
              </pre>

              {prop.status === 'candidate' ? (
                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                  <input
                    type="text"
                    aria-label={`提案 #${prop.id} 评审备注`}
                    value={reviewNotes[prop.id] ?? ''}
                    onChange={(e) =>
                      setReviewNotes((prev) => ({ ...prev, [prop.id]: e.target.value }))
                    }
                    placeholder="填写评审结论（如：同意经 PR 合入 / 拒绝原因）"
                    className="flex-1 text-xs bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onReviewProposal(
                          prop.id,
                          'accepted',
                          reviewNotes[prop.id]?.trim() || '评审通过，安排工程师提 PR 合入作者态。'
                        )
                      }
                      className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                    >
                      接受提案
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onReviewProposal(
                          prop.id,
                          'rejected',
                          reviewNotes[prop.id]?.trim() || '不符合口径或边界约束，予以拒绝。'
                        )
                      }
                      className="px-3.5 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg whitespace-nowrap"
                    >
                      拒绝提案
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-slate-500 font-mono">
                  评审人：{prop.reviewedBy ?? 'reviewer@erp'} · 备注：{prop.note}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
