import {
  BookOpen,
  Database,
  GitBranch,
  Layers,
  Terminal,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';

export type NavViewId = 'overview' | 'objects' | 'sandbox' | 'schema' | 'governance';

interface NavItem {
  id: NavViewId;
  label: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'overview',
    label: '架构与边界',
    description: '三层架构 · 边界 · 里程碑',
    icon: Layers,
  },
  {
    id: 'objects',
    label: '对象与语义',
    description: 'TBox · 消歧 · 归因套路',
    icon: BookOpen,
  },
  {
    id: 'sandbox',
    label: '只读工具台',
    description: '4 个 L0 只读工具',
    icon: Terminal,
  },
  {
    id: 'schema',
    label: '表结构与 DDL',
    description: '17 张表 · 3 视图 · 授权',
    icon: Database,
  },
  {
    id: 'governance',
    label: '发布与治理',
    description: '快照 · 漂移门禁 · 提案',
    icon: GitBranch,
  },
];

interface SidebarProps {
  activeView: NavViewId;
  onSelectView: (view: NavViewId) => void;
  activeVersion: string;
  hasDrift: boolean;
  candidateCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeView,
  onSelectView,
  activeVersion,
  hasDrift,
  candidateCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
        <div className="min-w-0">
          <div className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            OMS-lite
          </div>
          <div className="text-xs text-slate-500 mt-0.5 truncate">
            本体元数据服务工作台
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="关闭导航菜单"
          className="lg:hidden p-2 text-slate-500 hover:text-slate-900 rounded-md"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="主导航" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
                isActive
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon
                className={`w-4 h-4 mt-0.5 shrink-0 ${
                  isActive ? 'text-blue-600' : 'text-slate-400'
                }`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold whitespace-nowrap">{item.label}</span>
                  {item.id === 'governance' && (hasDrift || candidateCount > 0) && (
                    <span
                      className={`text-xs font-mono tabular-nums whitespace-nowrap ${
                        hasDrift ? 'text-rose-700 font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {hasDrift ? '漂移' : `${candidateCount} 待审`}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 truncate mt-0.5">{item.description}</div>
              </div>
            </button>
          );
        })}
      </nav>

      <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/70 space-y-2">
        <div className="text-xs text-slate-500">当前生效指针 · active</div>
        <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums truncate">
          {activeVersion}
        </div>
        <div className="text-xs text-slate-500">
          {hasDrift ? (
            <span className="text-rose-700 font-medium">作者态已修改，待发布同步</span>
          ) : (
            <span className="text-emerald-700 font-medium">与 git 作者态哈希一致</span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{navContent}</div>
        </div>
      )}
    </>
  );
}
