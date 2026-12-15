import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Download } from 'lucide-react';
import { useT } from '@/i18n';
import { EmptyState } from './States';

export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => React.ReactNode;
  /** Plain value used for sorting and CSV. Defaults to row[key]. */
  value?: (row: T) => string | number | null | undefined;
  numeric?: boolean;
  sortable?: boolean;
}

/** Spreadsheet-safe CSV (neutralises =,+,-,@ prefixes). */
export function toCsv<T>(rows: T[], columns: Column<T>[]): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const get = (row: T, c: Column<T>) => (c.value ? c.value(row) : (row as Record<string, unknown>)[c.key]);
  return [columns.map((c) => cell(c.header)).join(','), ...rows.map((r) => columns.map((c) => cell(get(r, c))).join(','))].join('\n');
}

export function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  caption: string;
  rowKey: (row: T) => string;
  csvName?: string;
  pageSize?: number;
  toolbar?: React.ReactNode;
  /** Controlled sorting (the caller passes rows already sorted, e.g. from the address bar). */
  sort?: { key: string; dir: 1 | -1 };
  onSort?: (sort: { key: string; dir: 1 | -1 }) => void;
  stickyHeader?: boolean;
  /** Stacked card per row, shown instead of the table below 768px. */
  card?: (row: T) => React.ReactNode;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({ rows, columns, caption, rowKey, csvName, pageSize = 20, toolbar, sort: controlled, onSort, stickyHeader, card, onRowClick }: DataTableProps<T>) {
  const { t } = useT();
  const [own, setOwn] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const sort = controlled ?? own;
  const setSort = onSort ?? setOwn;
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    if (!sort || onSort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return rows;
    const get = (r: T) => (col.value ? col.value(r) : (r as Record<string, unknown>)[col.key]) as string | number | null | undefined;
    return [...rows].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      if (x === y) return 0;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return (x > y ? 1 : -1) * sort.dir;
    });
  }, [rows, columns, sort, onSort]);

  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = sorted.slice(current * pageSize, current * pageSize + pageSize);

  return (
    <div className="rounded-3xl border border-line bg-surface shadow-1">
      {(toolbar || csvName) && (
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div className="flex flex-1 flex-wrap items-center gap-3">{toolbar}</div>
          {csvName && (
            <button
              type="button"
              onClick={() => downloadCsv(csvName, toCsv(sorted, columns))}
              className="inline-flex min-h-tap items-center gap-2 rounded-pill border border-line px-4 text-sm font-medium text-ink hover:border-accent hover:text-accent"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('common.export')}
            </button>
          )}
        </div>
      )}
      {rows.length === 0 ? (
        <div className="p-4">
          <EmptyState title={t('common.noResults')} />
        </div>
      ) : (
        <>
        {card && (
          <ul aria-label={caption} className="space-y-3 p-3 md:hidden">
            {visible.map((row) => (
              <li key={rowKey(row)}>{card(row)}</li>
            ))}
          </ul>
        )}
        <div className={`overflow-x-auto ${stickyHeader ? 'max-h-[70vh] overflow-y-auto' : ''} ${card ? 'hidden md:block' : ''}`}>
          <table className="w-full min-w-[560px] text-left text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead className={stickyHeader ? 'sticky top-0 z-10 bg-surface' : undefined}>
              <tr className="border-b border-line text-xs uppercase tracking-wider text-muted">
                {columns.map((c) => {
                  const active = sort?.key === c.key;
                  return (
                    <th
                      key={c.key}
                      scope="col"
                      aria-sort={active ? (sort!.dir === 1 ? 'ascending' : 'descending') : undefined}
                      className={`px-4 py-3 font-medium ${c.numeric ? 'text-right' : ''}`}
                    >
                      {c.sortable === false ? (
                        c.header
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSort(active && sort!.dir === 1 ? { key: c.key, dir: -1 } : { key: c.key, dir: 1 })}
                          className="inline-flex min-h-[32px] items-center gap-1 uppercase hover:text-ink"
                        >
                          {c.header}
                          {active && (sort!.dir === 1 ? <ArrowUp className="h-3 w-3" aria-hidden="true" /> : <ArrowDown className="h-3 w-3" aria-hidden="true" />)}
                        </button>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`border-b border-line last:border-0 hover:bg-surface-2 ${onRowClick ? 'cursor-pointer' : ''}`}
                >
                  {columns.map((c) => (
                    <td key={c.key} className={`px-4 py-3 text-ink ${c.numeric ? 'text-right tabular' : ''}`}>
                      {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
      {pages > 1 && (
        <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-muted">
          <span className="tabular">{t('common.page', { page: current + 1, total: pages })}</span>
          <div className="flex gap-2">
            <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)} className="min-h-[40px] rounded-pill border border-line px-4 disabled:opacity-40">
              {t('common.previous')}
            </button>
            <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} className="min-h-[40px] rounded-pill border border-line px-4 disabled:opacity-40">
              {t('common.next')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
