interface ChipProps {
  map: Record<string, [string, string]>;
  value: string | null | undefined;
}

export function Chip({ map, value }: ChipProps) {
  const [label, cls] = (value && map[value]) || [value ?? '-', 'mute'];
  return <span className={`chip ${cls}`}>{label}</span>;
}
