import React from 'react';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  numeric?: boolean;
  hideOnMobile?: boolean;
  renderCell: (row: T) => React.ReactNode;
  mobileLabel?: string;
}

interface TableProps<T> {
  columns: TableColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  emptyState?: React.ReactNode;
  caption?: string;
}

export function Table<T>({
  columns,
  rows,
  getRowKey,
  onRowClick,
  emptyState,
  caption,
}: TableProps<T>) {
  if (rows.length === 0 && emptyState) {
    return <div>{emptyState}</div>;
  }

  return (
    <>
      {/* Desktop & tablet data table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-hairline bg-surface-subtle text-sm font-semibold text-slate">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`py-3 px-4 whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  }`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline text-base">
            {rows.map((row) => {
              const key = getRowKey(row);
              return (
                <tr
                  key={key}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={
                    onRowClick
                      ? 'hover:bg-surface-subtle/60 cursor-pointer transition-colors duration-150'
                      : 'hover:bg-surface-subtle/40 transition-colors duration-150'
                  }
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-3.5 px-4 align-top ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      } ${col.numeric ? 'tabular-nums' : ''}`}
                    >
                      {col.renderCell(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile list presentation (zero horizontal table clipping) */}
      <div className="md:hidden divide-y divide-hairline">
        {rows.map((row) => {
          const key = getRowKey(row);
          const visibleCols = columns.filter((c) => !c.hideOnMobile);
          return (
            <div
              key={key}
              className="p-4 space-y-2.5 bg-surface"
            >
              {visibleCols.map((col) => (
                <div
                  key={col.key}
                  className="flex items-start justify-between gap-3 text-base"
                >
                  <span className="text-sm font-medium text-slate shrink-0">
                    {col.mobileLabel ?? col.header}
                  </span>
                  <div className={`text-right min-w-0 ${col.numeric ? 'tabular-nums' : ''}`}>
                    {col.renderCell(row)}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </>
  );
}
