"use client";

import { useRef, useState } from "react";
import { RiFileExcel2Line } from "@remixicon/react";

import * as Button from "@/components/alignui/button";
import { guessNameColumn, guessPhoneColumn, leadLinesFromSheet } from "@/lib/phoneCalls/importColumns";

type Sheet = { fileName: string; headers: string[]; rows: string[][] };

/**
 * Import numbers from a CSV or Excel file: the person picks which column holds
 * the phone and which the name (guessed from the headers), and the lines go
 * into the campaign's "numbers" box to be checked before anything is added.
 * Read in the browser; nothing is uploaded until the campaign is created.
 */
export default function NumbersImport({ onLines }: { onLines: (lines: string[], fileName: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [phoneColumn, setPhoneColumn] = useState(-1);
  const [nameColumn, setNameColumn] = useState(-1);
  const [error, setError] = useState<string | null>(null);

  async function read(file: File) {
    setError(null);
    try {
      const XLSX = await import("xlsx");
      const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const worksheet = workbook.Sheets[workbook.SheetNames[0] ?? ""];
      if (!worksheet) throw new Error("The file has no worksheet");
      const values = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, blankrows: false, defval: "", raw: false });
      const headerRow = values[0];
      if (!headerRow || !headerRow.some((cell) => String(cell ?? "").trim())) throw new Error("The first row of the file needs column names");
      const headers = headerRow.map((cell, index) => String(cell ?? "").trim() || `Column ${index + 1}`);
      const rows = values.slice(1).map((row) => headers.map((_, column) => String(row[column] ?? "").trim())).filter((row) => row.some(Boolean));
      if (!rows.length) throw new Error("The file has no rows under the column names");
      const phone = guessPhoneColumn(headers, rows);
      setSheet({ fileName: file.name, headers, rows });
      setPhoneColumn(phone);
      setNameColumn(guessNameColumn(headers, phone));
    } catch (cause) {
      setSheet(null);
      setError(cause instanceof Error ? cause.message : "Could not read that file. Use a CSV or Excel file.");
    }
  }

  function reset() {
    setSheet(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  const select = "h-9 w-full rounded-lg border border-stroke-soft-200 bg-bg-white-0 px-2 text-paragraph-sm text-text-strong-950";
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-dashed border-stroke-soft-200 p-3">
      <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void read(file); }} />
      {!sheet ? (
        <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-3 text-left">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-bg-weak-50 ring-1 ring-inset ring-stroke-soft-200"><RiFileExcel2Line className="size-5 text-text-sub-600" /></span>
          <span className="min-w-0">
            <span className="block text-label-sm text-text-strong-950">Import a CSV or Excel file</span>
            <span className="block text-paragraph-xs text-text-sub-600">Pick the phone and name columns before anything is added.</span>
          </span>
        </button>
      ) : (
        <>
          <p className="truncate text-label-sm text-text-strong-950">{sheet.fileName} <span className="text-text-sub-600">· {sheet.rows.length} rows</span></p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-label-xs text-text-sub-600">
              Phone column
              <select className={select} value={phoneColumn} onChange={(event) => setPhoneColumn(Number(event.target.value))}>
                <option value={-1}>Choose…</option>
                {sheet.headers.map((header, index) => <option key={index} value={index}>{header}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-label-xs text-text-sub-600">
              Name column (optional)
              <select className={select} value={nameColumn} onChange={(event) => setNameColumn(Number(event.target.value))}>
                <option value={-1}>None</option>
                {sheet.headers.map((header, index) => <option key={index} value={index}>{header}</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button.Root
              variant="primary"
              mode="filled"
              size="small"
              disabled={phoneColumn < 0}
              onClick={() => {
                onLines(leadLinesFromSheet(sheet.rows, phoneColumn, nameColumn), sheet.fileName);
                reset();
              }}
            >
              Use these numbers
            </Button.Root>
            <Button.Root variant="neutral" mode="stroke" size="small" onClick={reset}>Choose another file</Button.Root>
          </div>
        </>
      )}
      {error && <p className="text-paragraph-xs text-error-base">{error}</p>}
    </div>
  );
}
