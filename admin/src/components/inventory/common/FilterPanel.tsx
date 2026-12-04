import { type FormEvent, type ReactNode, useState } from 'react';

interface Props {
  /** Thanh tìm kiếm (một ô nhập). */
  basic: ReactNode;
  /** Các ô lọc nâng cao (hiện khi bấm "Lọc nâng cao"). */
  advanced?: ReactNode;
  /** Dòng tổng kết bên trái, ví dụ "Tổng của bộ lọc …". */
  summary?: ReactNode;
  hint?: string;
  onSearch: () => void;
  onClear: () => void;
}

/** Khung tìm kiếm tách riêng khỏi bảng: trên là thanh tìm kiếm + nút Tìm kiếm, dưới là tổng kết + Lọc nâng cao / Xóa lọc. */
export function FilterPanel({ basic, advanced, summary, hint, onSearch, onClear }: Props) {
  const [open, setOpen] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    onSearch();
  }

  return (
    <form className="card" onSubmit={submit} style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 0 }}>{basic}</div>
        <button type="submit" className="btn btn--primary" style={{ height: 40, whiteSpace: 'nowrap' }}>Tìm kiếm</button>
      </div>
      {open && advanced && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10, alignItems: 'center', marginTop: 12 }}>{advanced}</div>
      )}
      <div style={{ borderTop: '1px dotted #cbd5e1', marginTop: 14, paddingTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div>{summary}</div>
          {hint && <div className="muted" style={{ fontSize: '0.8em', marginTop: 2 }}>{hint}</div>}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {advanced && (
            <button type="button" className="btn btn--ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open}>⚙ Lọc nâng cao</button>
          )}
          <button type="button" className="btn btn--ghost" onClick={onClear}>Xóa lọc</button>
        </div>
      </div>
    </form>
  );
}
