interface Props {
  page: number;
  totalPages: number;
  total?: number;
  onChange: (page: number) => void;
  /** Số trang đầu tiên của API (mặc định 1). */
  firstPage?: number;
}

/** Phân trang căn giữa: nút Trước/Sau và các số trang bấm được (rút gọn bằng dấu …). */
export function PageNumbers({ page, totalPages: rawTotalPages, onChange, firstPage = 1 }: Props) {
  const totalPages = Math.max(1, rawTotalPages);
  const cur = page - firstPage + 1;
  const go = (n: number) => onChange(n - 1 + firstPage);

  const nums: (number | '…')[] = [];
  const add = (n: number | '…') => { if (nums[nums.length - 1] !== n) nums.push(n); };
  for (let n = 1; n <= totalPages; n++) {
    if (n === 1 || n === totalPages || Math.abs(n - cur) <= 1) add(n);
    else add('…');
  }

  return (
    <nav aria-label="Phân trang" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 16 }}>
      <button type="button" className="btn btn--ghost btn--small" disabled={cur <= 1} onClick={() => go(cur - 1)} aria-label="Trang trước">‹</button>
      {nums.map((n, i) => n === '…'
        ? <span key={`e${i}`} className="muted" style={{ padding: '0 4px' }}>…</span>
        : (
          <button
            key={n}
            type="button"
            className={`btn btn--small ${n === cur ? 'btn--primary' : 'btn--ghost'}`}
            style={{ minWidth: 34 }}
            aria-current={n === cur ? 'page' : undefined}
            onClick={() => go(n)}
          >
            {n}
          </button>
        ))}
      <button type="button" className="btn btn--ghost btn--small" disabled={cur >= totalPages} onClick={() => go(cur + 1)} aria-label="Trang sau">›</button>
    </nav>
  );
}
