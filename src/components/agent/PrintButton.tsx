"use client";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="h-9 rounded-md bg-orange px-5 text-sm font-bold text-white hover:bg-blue">
      Print ticket
    </button>
  );
}
