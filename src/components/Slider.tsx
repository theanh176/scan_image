interface Props {
  label: string;
  min: number;
  max: number;
  value: number;
  onChange(v: number): void;
}

export function Slider({ label, min, max, value, onChange }: Props) {
  return (
    <label className="field">
      <span>{label} <b>{value}%</b></span>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(+e.target.value)} />
    </label>
  );
}
