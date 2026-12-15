import React from 'react';

/**
 * Inline-SVG charts (no chart library: recharts is not a client dependency). Colours come from the track
 * palette tokens. Every chart has a visually-hidden data table for screen readers.
 */
export interface Series {
  label: string;
  values: number[];
}

const SERIES_COLORS = ['var(--ek-track-1)', 'var(--ek-track-2)', 'var(--ek-track-3)', 'var(--ek-track-4)', 'var(--ek-track-5)', 'var(--ek-track-6)', 'var(--ek-track-7)'];

const SrTable: React.FC<{ caption: string; labels: string[]; series: Series[] }> = ({ caption, labels, series }) => (
  <table className="sr-only">
    <caption>{caption}</caption>
    <thead>
      <tr>
        <th scope="col">—</th>
        {series.map((s) => (
          <th key={s.label} scope="col">
            {s.label}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {labels.map((l, i) => (
        <tr key={l}>
          <th scope="row">{l}</th>
          {series.map((s) => (
            <td key={s.label}>{s.values[i]}</td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);

const Legend: React.FC<{ series: Series[] }> = ({ series }) =>
  series.length > 1 ? (
    <ul className="mt-3 flex flex-wrap gap-4 text-xs text-muted" aria-hidden="true">
      {series.map((s, i) => (
        <li key={s.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-pill" style={{ background: SERIES_COLORS[i % 7] }} />
          {s.label}
        </li>
      ))}
    </ul>
  ) : null;

const W = 560;
const H = 200;
const PAD = { l: 34, r: 8, t: 12, b: 26 };

function scale(series: Series[]) {
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const nice = Math.ceil(max / 5) * 5 || 5;
  return { max: nice, y: (v: number) => PAD.t + (H - PAD.t - PAD.b) * (1 - v / nice) };
}

const Grid: React.FC<{ max: number; y: (v: number) => number }> = ({ max, y }) => (
  <g aria-hidden="true">
    {[0, 0.5, 1].map((f) => (
      <g key={f}>
        <line x1={PAD.l} x2={W - PAD.r} y1={y(max * f)} y2={y(max * f)} stroke="var(--ek-line)" strokeDasharray={f ? '3 4' : undefined} />
        <text x={PAD.l - 6} y={y(max * f) + 4} textAnchor="end" fontSize="11" fill="var(--ek-muted)" className="tabular">
          {Math.round(max * f)}
        </text>
      </g>
    ))}
  </g>
);

export const BarChart: React.FC<{ labels: string[]; series: Series[]; caption: string }> = ({ labels, series, caption }) => {
  const { max, y } = scale(series);
  const band = (W - PAD.l - PAD.r) / Math.max(1, labels.length);
  const barW = Math.min(28, (band * 0.7) / series.length);
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={caption}>
        <Grid max={max} y={y} />
        {labels.map((l, i) => (
          <g key={l}>
            {series.map((s, si) => {
              const v = s.values[i] ?? 0;
              const bx = PAD.l + band * i + (band - barW * series.length) / 2 + si * barW;
              return <rect key={s.label} x={bx} y={y(v)} width={barW - 2} height={Math.max(0, y(0) - y(v))} rx="4" fill={SERIES_COLORS[si % 7]} />;
            })}
            <text x={PAD.l + band * i + band / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--ek-muted)">
              {l}
            </text>
          </g>
        ))}
      </svg>
      <Legend series={series} />
      <SrTable caption={caption} labels={labels} series={series} />
    </figure>
  );
};

export const DonutChart: React.FC<{ slices: { label: string; value: number }[]; caption: string; centre?: React.ReactNode }> = ({
  slices,
  caption,
  centre,
}) => {
  const total = Math.max(1, slices.reduce((s, x) => s + x.value, 0));
  const r = 42;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <figure className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="relative h-40 w-40 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label={caption}>
          <circle cx="50" cy="50" r={r} fill="none" stroke="var(--ek-line)" strokeWidth="12" />
          {slices.map((s, i) => {
            const len = (s.value / total) * c;
            const el = (
              <circle key={s.label} cx="50" cy="50" r={r} fill="none" stroke={SERIES_COLORS[i % 7]} strokeWidth="12" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} />
            );
            acc += len;
            return el;
          })}
        </svg>
        {centre && <div className="absolute inset-0 flex items-center justify-center text-center">{centre}</div>}
      </div>
      <ul className="space-y-1.5 text-sm">
        {slices.map((s, i) => (
          <li key={s.label} className="flex items-center gap-2 text-ink">
            <span className="h-2.5 w-2.5 rounded-pill" style={{ background: SERIES_COLORS[i % 7] }} aria-hidden="true" />
            {s.label}
            <span className="text-muted tabular">{Math.round((s.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </figure>
  );
};

/** Activity heatmap (teacher: students × chapters). values 0–100. Tint capped at 60% so ink text stays >= 5:1 in both themes. */
export const Heatmap: React.FC<{ rows: string[]; cols: string[]; values: number[][]; caption: string }> = ({ rows, cols, values, caption }) => (
  <div className="overflow-x-auto">
    <table className="border-separate border-spacing-1 text-xs">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col" className="sr-only">
            —
          </th>
          {cols.map((c) => (
            <th key={c} scope="col" className="max-w-[72px] truncate px-1 pb-1 text-left font-medium text-muted">
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={r}>
            <th scope="row" className="whitespace-nowrap pr-3 text-left font-medium text-ink">
              {r}
            </th>
            {cols.map((c, ci) => {
              const v = values[ri]?.[ci] ?? 0;
              return (
                <td
                  key={c}
                  title={`${r} · ${c}: ${v}%`}
                  className="h-8 w-14 rounded-lg text-center tabular text-ink"
                  style={{ background: `color-mix(in srgb, var(--ek-accent-vivid) ${Math.round(v * 0.6)}%, var(--ek-surface-2))` }}
                >
                  {v}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
