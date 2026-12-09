"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

// The Calendar's month switcher, in the app's own look (replaces the browser's month input).
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const key = (y: number, m: number) => `${y}-${String(m + 1).padStart(2, "0")}`;

export default function MonthPicker({ value, onChange }: { value: string; onChange: (month: string) => void }) {
  const y = Number(value.slice(0, 4)), m = Number(value.slice(5, 7)) - 1;
  const now = new Date(), thisMonth = key(now.getFullYear(), now.getMonth());
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(y);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) setYear(y); }, [open, y]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const step = (d: number) => { const t = new Date(Date.UTC(y, m + d, 1)); onChange(key(t.getUTCFullYear(), t.getUTCMonth())); };
  const pick = (mm: number) => { onChange(key(year, mm)); setOpen(false); };

  return (
    <div className="mp" ref={box}>
      <button type="button" className="mpArrow" aria-label="Previous month" onClick={() => step(-1)}><ChevronLeft size={17} /></button>
      <button type="button" className="mpLabel" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <i>{FULL[m]}</i> <span>{y}</span>
      </button>
      <button type="button" className="mpArrow" aria-label="Next month" onClick={() => step(1)}><ChevronRight size={17} /></button>
      {value !== thisMonth && <button type="button" className="mpToday" onClick={() => onChange(thisMonth)}>Today</button>}
      {open && <div className="mpPop" role="dialog" aria-label="Choose a month">
        <div className="mpYear">
          <button type="button" aria-label="Previous year" onClick={() => setYear(v => v - 1)}><ChevronLeft size={15} /></button>
          <b>{year}</b>
          <button type="button" aria-label="Next year" onClick={() => setYear(v => v + 1)}><ChevronRight size={15} /></button>
        </div>
        <div className="mpGrid">{MONTHS.map((label, i) => {
          const k = key(year, i);
          return <button type="button" key={label} className={(k === value ? "on" : "") + (k === thisMonth ? " now" : "")} onClick={() => pick(i)}>{label}</button>;
        })}</div>
      </div>}
    </div>
  );
}
