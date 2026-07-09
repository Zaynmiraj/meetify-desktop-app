interface LevelMeterProps {
  level: number; // 0..1
  label: string;
}

/** A labeled horizontal audio-level meter, e.g. for "Mic" / "System". */
export default function LevelMeter({ level, label }: LevelMeterProps) {
  const pct = Math.round(Math.max(0, Math.min(1, level)) * 100);

  return (
    <div className="level-meter">
      <span className="level-meter__label">{label}</span>
      <div
        className="level-meter__track"
        role="meter"
        aria-label={`${label} level`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="level-meter__fill" style={{ width: `${pct}%` }} />
        <div className="level-meter__ticks" aria-hidden="true" />
      </div>
    </div>
  );
}
