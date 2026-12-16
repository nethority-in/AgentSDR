/**
 * Pure helpers for importing numbers from a spreadsheet into a call campaign
 * (client-safe, no I/O): which column holds the phone and which the name, and
 * the "number, name" lines the campaign's paste box understands.
 */

const squash = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

const PHONE_HEADERS = ["phone", "phonenumber", "mobile", "mobilenumber", "mobileno", "whatsapp", "whatsappnumber", "cell", "cellphone", "contactnumber", "telephone", "tel", "number", "phoneno", "workphone", "contact"];
const NAME_HEADERS = ["name", "fullname", "contactname", "leadname", "firstname", "first", "customername"];

/** The index of the header that looks like a phone column, else the column whose cells look most like numbers, else -1. */
export function guessPhoneColumn(headers: string[], rows: string[][]): number {
  const byHeader = headers.findIndex((header) => PHONE_HEADERS.includes(squash(header)));
  if (byHeader >= 0) return byHeader;
  let best = -1;
  let bestShare = 0;
  headers.forEach((_, column) => {
    const cells = rows.slice(0, 50).map((row) => row[column] ?? "").filter(Boolean);
    if (!cells.length) return;
    const share = cells.filter((cell) => cell.replace(/\D/g, "").length >= 7 && !/[a-z]{3,}/i.test(cell)).length / cells.length;
    if (share > bestShare) {
      best = column;
      bestShare = share;
    }
  });
  return bestShare >= 0.6 ? best : -1;
}

/** The index of the header that looks like a name column, or -1. */
export function guessNameColumn(headers: string[], exclude: number): number {
  return headers.findIndex((header, column) => column !== exclude && NAME_HEADERS.includes(squash(header)));
}

/** "number, name" lines from the chosen columns; rows with no number are dropped. */
export function leadLinesFromSheet(rows: string[][], phoneColumn: number, nameColumn: number): string[] {
  const lines: string[] = [];
  for (const row of rows) {
    const phone = (row[phoneColumn] ?? "").trim();
    if (!phone) continue;
    const name = nameColumn >= 0 ? (row[nameColumn] ?? "").trim().replace(/[,;\t]/g, " ") : "";
    lines.push(name ? `${phone}, ${name}` : phone);
  }
  return lines;
}
