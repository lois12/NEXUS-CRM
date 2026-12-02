import type { LucideIcon } from 'lucide-react';

export interface BuilderMenuItem {
  id: string;
  label: string;
  icon: LucideIcon;
}

interface Props {
  items: BuilderMenuItem[];
  active: string;
  onSelect: (id: string) => void;
}

/** Левое меню-рейка сборщика кадра: на lg+ докнуто к сайдбару NEXUS */
export default function BuilderMenu({ items, active, onSelect }: Props) {
  return (
    <nav className="fm-menu" aria-label="Сборка кадра">
      <div className="fm-menu-title">Сборка кадра</div>
      {items.map((item) => {
        const Icon = item.icon;
        const isActive = active === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            className={`fm-menu-item${isActive ? ' is-active' : ''}`}
            aria-current={isActive ? 'true' : undefined}
          >
            <Icon className="w-4 h-4 flex-shrink-0" />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
