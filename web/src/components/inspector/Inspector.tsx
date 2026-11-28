import { Tabs } from 'radix-ui';
import { useUI, type RightTab } from '../../store/ui';
import { SelectionPanel } from './SelectionPanel';
import { PosterInfoPanel } from './PosterInfoPanel';
import { ThemePanel } from './ThemePanel';
import { AdvancedPanel } from './AdvancedPanel';

const TABS: { id: RightTab; label: string }[] = [
  { id: 'selection', label: 'Selection' },
  { id: 'poster', label: 'Poster info' },
  { id: 'theme', label: 'Theme' },
  { id: 'advanced', label: 'Advanced' },
];

export function Inspector() {
  const tab = useUI((s) => s.rightTab);
  const open = useUI((s) => s.rightOpen);
  if (!open) return null;
  return (
    <Tabs.Root value={tab} onValueChange={(v) => useUI.getState().set({ rightTab: v as RightTab })} className="flex h-full w-[18.75rem] min-h-0 flex-col border-l border-neutral-200 bg-white">
      <Tabs.List className="flex flex-none border-b border-neutral-200 px-1" aria-label="Inspector">
        {TABS.map((t) => (
          <Tabs.Trigger
            key={t.id}
            value={t.id}
            className="relative flex-1 px-1 py-2.5 text-xs font-medium text-neutral-500 hover:text-neutral-800 data-[state=active]:text-accent-800 data-[state=active]:after:absolute data-[state=active]:after:inset-x-2 data-[state=active]:after:bottom-0 data-[state=active]:after:h-0.5 data-[state=active]:after:rounded-full data-[state=active]:after:bg-accent-600"
          >
            {t.label}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <div className="scroll-thin min-h-0 flex-1 overflow-auto">
        <Tabs.Content value="selection" className="outline-none">
          <SelectionPanel />
        </Tabs.Content>
        <Tabs.Content value="poster" className="outline-none">
          <PosterInfoPanel />
        </Tabs.Content>
        <Tabs.Content value="theme" className="outline-none">
          <ThemePanel />
        </Tabs.Content>
        <Tabs.Content value="advanced" className="outline-none">
          <AdvancedPanel />
        </Tabs.Content>
      </div>
    </Tabs.Root>
  );
}
