import { Tabs } from 'radix-ui';
import { BookOpen, Images, ListTree, Plus, Stethoscope } from 'lucide-react';
import { useUI, type LeftTab } from '../../store/ui';
import { Outline } from './Outline';
import { AssetsPanel } from './AssetsPanel';
import { ReferencesPanel } from './ReferencesPanel';
import { HealthPanel, useIssueCount } from './HealthPanel';
import { InsertList } from '../InsertMenu';
import { Tip, cx } from '../ui/primitives';

const TABS: { id: LeftTab; label: string; icon: typeof ListTree }[] = [
  { id: 'outline', label: 'Outline', icon: ListTree },
  { id: 'insert', label: 'Insert', icon: Plus },
  { id: 'assets', label: 'Images', icon: Images },
  { id: 'references', label: 'References', icon: BookOpen },
  { id: 'health', label: 'Layout & errors', icon: Stethoscope },
];

export function Sidebar() {
  const tab = useUI((s) => s.leftTab);
  const open = useUI((s) => s.leftOpen);
  const issues = useIssueCount();
  return (
    <Tabs.Root
      value={tab}
      onValueChange={(v) => useUI.getState().set({ leftTab: v as LeftTab, leftOpen: true })}
      orientation="vertical"
      className="flex h-full min-h-0 border-r border-neutral-200 bg-white"
    >
      <Tabs.List className="flex w-12 flex-none flex-col items-center gap-1 border-r border-neutral-200 bg-neutral-50 py-2" aria-label="Sidebar">
        {TABS.map((t) => (
          <Tip key={t.id} label={t.label} side="right">
            <Tabs.Trigger
              value={t.id}
              aria-label={t.label}
              // Radix switches tabs on mousedown, so a click handler would already see the new tab as active:
              // decide here, before the switch, whether this is a click on the open tab (which folds the panel).
              onMouseDown={(e) => {
                const ui = useUI.getState();
                if (e.button === 0 && ui.leftTab === t.id) ui.set({ leftOpen: !ui.leftOpen });
              }}
              className="relative flex size-9 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-800 data-[state=active]:bg-accent-100 data-[state=active]:text-accent-800"
            >
              <t.icon className="size-[1.125rem]" />
              {t.id === 'health' && issues.count > 0 && (
                <span
                  className={cx(
                    'absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[0.625rem] font-semibold text-white',
                    issues.errors ? 'bg-red-600' : 'bg-amber-500',
                  )}
                >
                  {issues.count}
                </span>
              )}
            </Tabs.Trigger>
          </Tip>
        ))}
      </Tabs.List>
      {open && (
        <div className="flex min-h-0 w-[16.5rem] flex-col">
          <Tabs.Content value="outline" className="min-h-0 flex-1 outline-none data-[state=active]:flex data-[state=active]:flex-col">
            <Outline />
          </Tabs.Content>
          <Tabs.Content value="insert" className="scroll-thin min-h-0 flex-1 overflow-auto p-2 outline-none">
            <PanelTitle title="Insert" hint="Adds after the selected item. You can also drag images from your computer onto the poster." />
            <InsertList />
          </Tabs.Content>
          <Tabs.Content value="assets" className="min-h-0 flex-1 outline-none data-[state=active]:flex data-[state=active]:flex-col">
            <AssetsPanel />
          </Tabs.Content>
          <Tabs.Content value="references" className="min-h-0 flex-1 outline-none data-[state=active]:flex data-[state=active]:flex-col">
            <ReferencesPanel />
          </Tabs.Content>
          <Tabs.Content value="health" className="min-h-0 flex-1 outline-none data-[state=active]:flex data-[state=active]:flex-col">
            <HealthPanel />
          </Tabs.Content>
        </div>
      )}
    </Tabs.Root>
  );
}

export function PanelTitle({ title, hint, right }: { title: string; hint?: string; right?: React.ReactNode }) {
  return (
    <div className="px-1.5 pt-1 pb-2">
      <div className="flex items-center justify-between">
        <h2 className="text-[0.8125rem] font-semibold text-neutral-800">{title}</h2>
        {right}
      </div>
      {hint && <p className="mt-0.5 text-[0.6875rem] leading-snug text-neutral-500">{hint}</p>}
    </div>
  );
}
