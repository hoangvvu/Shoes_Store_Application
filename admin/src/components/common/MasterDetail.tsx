import { useState, type FormEvent, type ReactNode } from 'react';

/* ===== CSS gộp trực tiếp vào file (không cần masterDetail.css nữa) ===== */
const MASTER_DETAIL_CSS = `
/* Bố cục danh sách + cột "Chi tiết" (dùng chung cho Khách hàng, Nhân viên). */
.md-search{margin-bottom:12px;padding:12px 14px}
.md-search__top{display:flex;gap:8px;width:100%;align-items:stretch}
.md-search__top .search{flex:1 1 auto;min-width:0;width:100%;height:36px;box-sizing:border-box;margin:0}
/* Nút Tìm kiếm: cao bằng thanh tìm kiếm (36px), không xuống dòng, không bị co lại */
.md-search__top .btn{flex:0 0 auto;height:36px;box-sizing:border-box;padding:0 18px;margin:0;line-height:1;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center}
.md-search__bottom{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:10px;flex-wrap:wrap}
.md-search__summary{font-size:.92rem}
.md-search__btns{display:flex;gap:8px}
.md-adv{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:10px;padding-top:10px;border-top:1px solid var(--border,#e5e7eb)}
.md-adv .select,.md-adv input{width:100%;height:36px;box-sizing:border-box;margin:0}

.md-layout{display:grid;grid-template-columns:minmax(0,1fr) 400px;gap:12px;height:calc(100vh - 230px);min-height:520px}
.md-col{display:flex;flex-direction:column;min-height:0;margin:0!important;padding:0!important;overflow:hidden}
.md-scroll{flex:1 1 auto;min-height:0;overflow:auto}
.md-table th{position:sticky;top:0;z-index:1;height:38px;background:var(--card-bg,#fff);box-sizing:border-box}
.md-table tbody tr{cursor:pointer}
.md-table tbody tr.is-selected{background:rgba(0,0,0,.05)}
.md-table tbody tr:hover{background:rgba(0,0,0,.03)}

.md-col__head{display:flex;align-items:center;justify-content:space-between;height:38px;min-height:38px;padding:0 12px;box-sizing:border-box;border-bottom:1px solid var(--border,#e5e7eb);font-weight:600;font-size:.9rem}
.md-close{width:24px;height:24px;line-height:22px;padding:0;border:1px solid var(--border,#e5e7eb);border-radius:6px;background:transparent;cursor:pointer;font-size:.8rem}
.md-empty{display:flex;align-items:center;justify-content:center;flex:1;padding:24px;text-align:center}

.md-pager{display:flex;justify-content:center;align-items:center;gap:4px;padding:10px;border-top:1px solid var(--border,#e5e7eb)}
.md-pager button{min-width:30px;height:30px;padding:0 8px;border:1px solid var(--border,#e5e7eb);border-radius:6px;background:transparent;cursor:pointer;color:inherit}
.md-pager button.is-active{font-weight:700;border-color:currentColor}
.md-pager button:disabled{opacity:.4;cursor:default}
.md-pager span{padding:0 4px}

.md-body{padding:14px;display:flex;flex-direction:column;gap:12px}
.md-top{text-align:center}
.md-amount{font-size:1.9rem;font-weight:700;line-height:1.2}
.md-top__name{margin-top:4px;font-weight:600}
.md-top__sub{display:flex;gap:6px;justify-content:center;align-items:center;margin-top:6px;flex-wrap:wrap}
.md-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.md-tabs{display:flex;border-bottom:1px solid var(--border,#e5e7eb)}
.md-tabs button{flex:1;padding:8px 0;border:0;border-bottom:2px solid transparent;background:transparent;cursor:pointer;color:inherit}
.md-tabs button.is-active{font-weight:700;border-bottom-color:currentColor}
.md-box{border:1px solid var(--border,#e5e7eb);border-radius:8px;padding:10px 12px}
.md-box__title{font-weight:600;margin-bottom:6px}
.md-row{display:flex;justify-content:space-between;gap:12px;padding:5px 0;font-size:.92rem}
.md-row>span:first-child{color:var(--muted,#6b7280);flex:0 0 auto}
.md-row>span:last-child{text-align:right;min-width:0;overflow-wrap:anywhere}
.md-card-item{border:1px solid var(--border,#e5e7eb);border-radius:8px;padding:8px 10px;margin-bottom:8px;font-size:.92rem}
.md-card-item__line{display:flex;justify-content:space-between;gap:8px}

@media (max-width:1000px){.md-layout{grid-template-columns:1fr;height:auto}.md-col{max-height:70vh}}
`;

/** Chèn CSS vào <head> đúng 1 lần. */
if (typeof document !== 'undefined' && !document.getElementById('master-detail-css')) {
  const el = document.createElement('style');
  el.id = 'master-detail-css';
  el.textContent = MASTER_DETAIL_CSS;
  document.head.appendChild(el);
}

/** Khung tìm kiếm: 1 thanh tìm + nút Tìm kiếm; bên dưới là tổng kết, Lọc nâng cao, Xóa lọc. */
export function SearchPanel(props: {
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  onSearch: () => void;
  onClear: () => void;
  summary: ReactNode;
  /** Các ô lọc nâng cao (select/input), tự chia đều và cùng chiều cao. */
  advanced?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  function submit(e: FormEvent) {
    e.preventDefault();
    props.onSearch();
  }
  return (
    <form className="card md-search" onSubmit={submit}>
      <div className="md-search__top">
        <input className="search" placeholder={props.placeholder} value={props.value} onChange={(e) => props.onChange(e.target.value)} />
        <button type="submit" className="btn btn--primary">Tìm kiếm</button>
      </div>
      <div className="md-search__bottom">
        <div className="md-search__summary">{props.summary}</div>
        <div className="md-search__btns">
          {props.advanced && (
            <button type="button" className="btn btn--ghost" onClick={() => setOpen((o) => !o)}>
              Lọc nâng cao {open ? '▴' : '▾'}
            </button>
          )}
          <button type="button" className="btn btn--ghost" onClick={props.onClear}>Xóa lọc</button>
        </div>
      </div>
      {open && props.advanced && <div className="md-adv">{props.advanced}</div>}
    </form>
  );
}

/** Số trang căn giữa, bấm được; luôn hiện ít nhất trang 1. Trang đầu của API là 1. */
export function PagerNumbers({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (p: number) => void }) {
  const total = Math.max(1, totalPages);
  const items: (number | '…')[] = [];
  if (total <= 7) for (let i = 1; i <= total; i++) items.push(i);
  else {
    items.push(1);
    if (page > 3) items.push('…');
    for (let i = Math.max(2, page - 1); i <= Math.min(total - 1, page + 1); i++) items.push(i);
    if (page < total - 2) items.push('…');
    items.push(total);
  }
  return (
    <div className="md-pager">
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Trang trước">‹</button>
      {items.map((it, i) =>
        it === '…' ? <span key={`e${i}`}>…</span> : (
          <button key={it} type="button" className={it === page ? 'is-active' : ''} onClick={() => onChange(it)}>{it}</button>
        ))}
      <button type="button" disabled={page >= total} onClick={() => onChange(page + 1)} aria-label="Trang sau">›</button>
    </div>
  );
}

/** Cột "Chi tiết" bên phải: cao bằng bảng, cuộn bên trong, nút ✕ ở thanh tiêu đề. */
export function DetailColumn({ onClose, children }: { onClose?: () => void; children?: ReactNode }) {
  return (
    <aside className="card md-col">
      <div className="md-col__head">
        <span>Chi tiết</span>
        {onClose && <button type="button" className="md-close" onClick={onClose} aria-label="Đóng">✕</button>}
      </div>
      {children ? <div className="md-scroll">{children}</div> : (
        <div className="md-empty muted">Chọn một dòng trong bảng để xem chi tiết.</div>
      )}
    </aside>
  );
}

export function Box({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="md-box">
      {title && <div className="md-box__title">{title}</div>}
      {children}
    </div>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="md-row"><span>{label}</span><span>{children}</span></div>;
}
