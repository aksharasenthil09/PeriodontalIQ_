import { cn } from "@/lib/utils";

export type StatTint = "blue" | "amber" | "green" | "violet";

interface SummaryCardProps {
  title: string;
  value: string | number;
  description?: string;
  icon: React.ElementType;
  tint: StatTint;
  className?: string;
}

const tintStyles: Record<StatTint, { card: string; icon: string; label: string }> = {
  blue: {
    card: "bg-stat-blue",
    icon: "bg-stat-blue-strong/15 text-stat-blue-strong",
    label: "text-stat-blue-strong",
  },
  amber: {
    card: "bg-stat-amber",
    icon: "bg-stat-amber-strong/15 text-stat-amber-strong",
    label: "text-stat-amber-strong",
  },
  green: {
    card: "bg-stat-green",
    icon: "bg-stat-green-strong/15 text-stat-green-strong",
    label: "text-stat-green-strong",
  },
  violet: {
    card: "bg-stat-violet",
    icon: "bg-stat-violet-strong/15 text-stat-violet-strong",
    label: "text-stat-violet-strong",
  },
};

export function SummaryCard({ title, value, description, icon: Icon, tint, className }: SummaryCardProps) {
  const styles = tintStyles[tint];

  return (
    <div
      className={cn(
        "rounded-xl p-5 shadow-card transition-transform duration-200 hover:-translate-y-0.5",
        styles.card,
        className,
      )}
    >
      <div className="flex items-center gap-3">
        <div className={cn("flex h-10 w-10 items-center justify-center rounded-lg", styles.icon)}>
          <Icon className="h-5 w-5" />
        </div>
        <p className={cn("text-sm font-semibold", styles.label)}>{title}</p>
      </div>
      <div className="mt-4 text-3xl font-bold tracking-tight text-foreground">{value}</div>
      {description && (
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      )}
    </div>
  );
}
