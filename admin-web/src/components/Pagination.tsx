interface PaginationProps {
  offset: number;
  limit: number;
  count: number;
  total: number;
  onChange: (nextOffset: number) => void;
}

export function Pagination({
  offset,
  limit,
  count,
  total,
  onChange,
}: PaginationProps) {
  const from = offset + 1;
  const to = offset + count;

  return (
    <div className="pager">
      <span>
        {from}–{to} dari {total}
      </span>
      <button
        className="btn small"
        type="button"
        disabled={offset === 0}
        onClick={() => onChange(Math.max(0, offset - limit))}
      >
        Sebelumnya
      </button>
      <button
        className="btn small"
        type="button"
        disabled={to >= total}
        onClick={() => onChange(offset + limit)}
      >
        Berikutnya
      </button>
    </div>
  );
}
