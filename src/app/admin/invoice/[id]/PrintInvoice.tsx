"use client";

export function PrintInvoice() {
  return <button className="rounded-md bg-stone-900 px-4 py-2 text-white print:hidden" onClick={() => window.print()}>Print / save PDF</button>;
}
