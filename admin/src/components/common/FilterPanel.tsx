import { useState, type FormEvent, type ReactNode } from 'react';

/* ===== CSS gộp trực tiếp vào file (không cần FilterPanel.css nữa) ===== */
const FILTER_PANEL_CSS = `
.fp{padding:16px 20px;margin-bottom:16px}
.fp__row{display:flex;gap:12px;align-items:center;width:100%}
.fp__input{flex:1 1 auto;min-width:0;width:100%;height:40px;box-sizing:border-box;padding:0 14px;border:1px solid var(--border,#d9dce3);border-radius:8px;font:inherit;background:#fff}
/* Nút Tìm kiếm: cao bằng thanh tìm kiếm (40px), không xuống dòng, không bị co lại */
.fp__row .btn,.fp__actions .btn--primary{flex:0 0 auto;height:40px;box-sizing:border-box;padding-top:0;padding-bottom:0;white-space:nowrap}
.fp__row .btn{padding-left:20px;padding-right:20px}
.fp__bar{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:12px;flex-wrap:wrap}
.fp__actions{display:flex;gap:8px}
.fp__advanced{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-top:12px;padding-top:12px;border-top:1px solid var(--border,#e5e7eb)}
.fp__advanced select,.fp__advanced .select{width:100%;height:auto;min-height:40px;line-height:1.4;padding:8px 32px 8px 12px;box-sizing:border-box}
.md-layout.md-layout--solo{display:block}
.md-layout.md-layout--solo>.md-col{width:100%;max-width:none}
.md-table--fixed{table-layout:fixed;width:100%}
.md-table--fixed th,.md-table--fixed td{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.md-table--fixed td.num+td,.md-table--fixed th.num+th{padding-left:32px}
.list-actions{display:flex;justify-content:flex-end;margin-bottom:12px}
.fp__field{display:flex;flex-direction:column;gap:4px;font-size:13px;color:#64748b}
.fp__field input[type=date]{height:40px;padding:0 12px;border:1px solid var(--border,#d9dce3);border-radius:8px;font:inherit;background:#fff;box-sizing:border-box;width:100%}
`;

/** Chèn CSS vào <head> đúng 1 lần. */
if (typeof document !== 'undefined' && !document.getElementById('filter-panel-css')) {
  const el = document.createElement('style');
  el.id = 'filter-panel-css';
  el.textContent = FILTER_PANEL_CSS;
  document.head.appendChild(el);
}

interface Props {
  /** Bỏ trống placeholder/value/onChange = không có ô nhập chữ (chỉ lọc nâng cao). */
  placeholder?: string;
  value?: string;
  onChange?: (v: string) => void;
  onSearch: () => void;
  onClear: () => void;
  summary: ReactNode;
  advanced?: ReactNode;
}

/** Ô tìm kiếm + bộ lọc nâng cao (thanh tìm kiếm kéo dài hết ô, select không bị cắt chữ). */
export function FilterPanel({ placeholder, value, onChange, onSearch, onClear, summary, advanced }: Props) {
  const [open, setOpen] = useState(true);

  function submit(e: FormEvent) {
    e.preventDefault();
    onSearch();
  }

  return (
    <section className="card fp">
      {onChange && (
        <form className="fp__row" onSubmit={submit}>
          <input className="fp__input" value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
          <button type="submit" className="btn btn--primary">Tìm kiếm</button>
        </form>
      )}
      <div className="fp__bar">
        <div>{summary}</div>
        <div className="fp__actions">
          {!onChange && <button type="button" className="btn btn--primary" onClick={onSearch}>Tìm kiếm</button>}
          {advanced && (
            <button type="button" className="btn btn--outline" onClick={() => setOpen((o) => !o)}>
              Lọc nâng cao {open ? '▴' : '▾'}
            </button>
          )}
          <button type="button" className="btn btn--outline" onClick={onClear}>Xóa lọc</button>
        </div>
      </div>
      {advanced && open && <div className="fp__advanced">{advanced}</div>}
    </section>
  );
}
