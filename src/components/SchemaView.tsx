import { useMemo, useState } from 'react';
import { Check, Copy, Lock, Search } from 'lucide-react';
import { ONTOLOGY_SCHEMA_OBJECTS } from '../ontology/seedData';
import type { SchemaTableDefinition } from '../ontology/types';

type SchemaCategoryFilter = 'all' | SchemaTableDefinition['category'];

const CATEGORY_LABELS: Record<SchemaCategoryFilter, string> = {
  all: '全部 (20)',
  versioning: '发布与指针 (3)',
  tbox: '核心 TBox (6)',
  semantics: '语义与套路 (6)',
  discovery: '发现与提案 (2)',
  views: '说明视图 (3)',
};

export function SchemaView() {
  const [category, setCategory] = useState<SchemaCategoryFilter>('all');
  const [search, setSearch] = useState<string>('');
  const [selectedName, setSelectedName] = useState<string>('ontology.object_types');
  const [copied, setCopied] = useState<boolean>(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ONTOLOGY_SCHEMA_OBJECTS.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.purpose.toLowerCase().includes(q) ||
        item.keyColumns.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [category, search]);

  const activeItem =
    ONTOLOGY_SCHEMA_OBJECTS.find((o) => o.name === selectedName) ??
    filtered[0] ??
    ONTOLOGY_SCHEMA_OBJECTS[0];

  const handleCopyDdl = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(activeItem.ddl).catch(() => {});
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Header & Security Contract summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-900">
              PostgreSQL Schema 设计（ontology.* · 17 表 + 3 说明视图）
            </h1>
            <p className="text-sm text-slate-600">
              定义表第一列统一为 <code className="font-mono text-slate-900">version</code>，复合主键{' '}
              <code className="font-mono text-slate-900">(version, ...)</code>，挂{' '}
              <code className="font-mono text-slate-900">platform.forbid_append_only_mutation()</code>{' '}
              触发器禁止 UPDATE/DELETE；运行时角色仅授 SELECT。
            </p>
          </div>
          <div className="text-xs font-mono text-slate-600 shrink-0 lg:text-right space-y-1">
            <div>迁移文件：migrations/0027_ontology_metadata.sql</div>
            <div className="text-emerald-700 font-medium">无 tenant_id · 平台全局只读 · 租户隔离在 Object 视图层</div>
          </div>
        </div>

        {/* Filter bar */}
        <div className="pt-4 border-t border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="表分类筛选"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
          >
            {(Object.keys(CATEGORY_LABELS) as SchemaCategoryFilter[]).map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={category === cat}
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  category === cat
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="筛选表名或列名"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="筛选表名 / 列名 / 用途..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
      </section>

      {/* Split Explorer: Left List + Right DDL & Permissions */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 text-xs font-semibold text-slate-600 flex justify-between">
            <span>对象清单</span>
            <span className="font-mono tabular-nums">{filtered.length} 项</span>
          </div>
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              未找到匹配 &ldquo;{search}&rdquo; 的表或视图。
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[600px] overflow-y-auto">
              {filtered.map((item) => {
                const isSelected = item.name === activeItem.name;
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => setSelectedName(item.name)}
                    className={`w-full text-left px-5 py-3.5 transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900">
                        {item.name}
                      </span>
                      <span className="text-xs font-mono text-slate-500 whitespace-nowrap">
                        {item.kind === 'view'
                          ? 'VIEW'
                          : item.appendOnly
                          ? 'APPEND-ONLY'
                          : 'POINTER/LEDGER'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                      {item.purpose}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500">
                <span>{activeItem.kind.toUpperCase()}</span>
                <span aria-hidden="true">·</span>
                <span>PK: {activeItem.primaryKey}</span>
                <span aria-hidden="true">·</span>
                <span>写入方：{activeItem.writer}</span>
              </div>
              <h2 className="font-mono text-lg font-bold text-slate-900">{activeItem.name}</h2>
              <p className="text-sm text-slate-600">{activeItem.purpose}</p>
            </div>
            <button
              type="button"
              onClick={handleCopyDdl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? '已复制 DDL' : '复制 DDL'}</span>
            </button>
          </div>

          {/* Key columns */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500">关键列定义</h3>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-xs text-slate-800">
              {activeItem.keyColumns.map((col, idx) => (
                <span key={col} className="inline-flex items-center gap-2">
                  {idx > 0 && <span aria-hidden="true" className="text-slate-300">·</span>}
                  <span>{col}</span>
                </span>
              ))}
            </div>
          </div>

          {/* DDL Code block */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500">PostgreSQL DDL 骨架</h3>
            <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs leading-relaxed overflow-x-auto font-mono">
              {activeItem.ddl}
            </pre>
          </div>

          {/* Security & Immutability Matrix */}
          <div className="space-y-3 pt-2 border-t border-slate-200">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              <span>授权边界与不可变触发器</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">owner（发布角色）</div>
                <div className="mt-1 font-mono font-semibold text-slate-900">
                  {activeItem.grants.owner}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">app_tenant_runtime</div>
                <div className="mt-1 font-mono font-semibold text-emerald-700">
                  {activeItem.grants.appTenantRuntime}
                </div>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div className="text-slate-500">app_readonly_analytics</div>
                <div className="mt-1 font-mono font-semibold text-emerald-700">
                  {activeItem.grants.appReadonlyAnalytics}
                </div>
              </div>
            </div>
            <div className="text-xs text-slate-600 leading-relaxed">
              {activeItem.appendOnly
                ? '不可变保护：挂载 platform.forbid_append_only_mutation() 触发器，任何 UPDATE / DELETE 立即抛错中止。'
                : activeItem.name === 'ontology.release_pointers'
                ? '指针特例：全表唯一允许 UPDATE 的单行表（name = active），禁止 DELETE 且外键强约束目标版本必须存在于 releases。'
                : '离线评审台账：仅记录候选提案与人工审批备注，不参与 describe / query 运行时读取。'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
