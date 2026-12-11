import { CFB, utils, write } from "@e965/xlsx";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

export function workbook(format = "xlsx", date1904 = false) {
  const book = utils.book_new();
  book.Workbook = { WBProps: { date1904 } };
  for (let month = 1; month <= 12; month++) {
    const sheet = utils.aoa_to_sheet([
      ["Extrato sintético"],
      [],
      [undefined, "Data", "Descrição", "Valor"],
      [undefined, date1904 ? 1 : 45292, "Compra fictícia", -1250.5],
      [],
      [undefined, "Total", null, -1250.5],
      [],
      [undefined, "Outra tabela", "Data parcial", "01/02"],
      [undefined, "Movimento anterior", "30/12/2023", "R$ 12,34"],
      [undefined, "Movimento posterior", "02/01/2025", "=texto inerte"],
    ]);
    sheet.B4.z = "dd/mm/yyyy";
    sheet.D4.z = '"R$" #,##0.00';
    sheet["!merges"] = [utils.decode_range("A1:D1")];
    sheet["!rows"] = [{}, {}, {}, {}, { hidden: true }];
    sheet["!cols"] = [{ hidden: true }];
    sheet.D6.f = "SUM(D4:D5)";
    sheet.D7 = { t: "n", f: "SUM(D4:D6)" };
    utils.book_append_sheet(book, sheet, String(month).padStart(2, "0"));
  }
  utils.book_set_sheet_visibility(book, 11, 2);
  const bytes = new Uint8Array(write(book, { type: "array", bookType: format, cellStyles: true, compression: true }));
  return format === "xls" ? addBiffEvidence(bytes) : bytes;
}

function biffRecord(type, bytes) {
  const record = Buffer.alloc(bytes + 4);
  record.writeUInt16LE(type, 0);
  record.writeUInt16LE(bytes, 2);
  return record;
}

// The library reads these BIFF records but its fixture writer omits them.
function addBiffEvidence(bytes) {
  const container = CFB.read(bytes, { type: "array" });
  const workbook = CFB.find(container, "/Workbook");
  const raw = Buffer.from(workbook.content);
  const boundSheets = [];
  for (let at = 0; raw.readUInt16LE(at) !== 0x000a; at += 4 + raw.readUInt16LE(at + 2)) {
    if (raw.readUInt16LE(at) === 0x0085) boundSheets.push(at + 4);
  }
  const hiddenRow = biffRecord(0x0208, 16);
  hiddenRow.writeUInt16LE(4, 4);
  hiddenRow[16] = 0x20;
  const formula = (row, cached) => {
    const record = biffRecord(0x0006, 25);
    record.writeUInt16LE(row, 4);
    record.writeUInt16LE(3, 6);
    if (cached === null) {
      record[10] = 3;
      record.writeUInt16LE(0xffff, 16);
    } else record.writeDoubleLE(cached, 10);
    record.writeUInt16LE(3, 24);
    record[26] = 0x1e; // PtgInt
    record.writeUInt16LE(1, 27);
    return record;
  };
  const records = Buffer.concat([hiddenRow, formula(5, -1250.5), formula(6, null)]);
  let eof = raw.readUInt32LE(boundSheets[0]);
  while (raw.readUInt16LE(eof) !== 0x000a) eof += 4 + raw.readUInt16LE(eof + 2);
  for (const at of boundSheets.slice(1)) raw.writeUInt32LE(raw.readUInt32LE(at) + records.length, at);
  workbook.content = Buffer.concat([raw.subarray(0, eof), records, raw.subarray(eof)]);
  workbook.size = workbook.content.length;
  return new Uint8Array(CFB.write(container, { type: "array" }));
}

export function changeWorkbook(bytes, transform) {
  const parts = unzipSync(bytes);
  parts["xl/worksheets/sheet1.xml"] = strToU8(transform(strFromU8(parts["xl/worksheets/sheet1.xml"])));
  return zipSync(parts);
}

const bank = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:USASCII
CHARSET:1252

<OFX>
<SIGNONMSGSRSV1><SONRS><FI><ORG>Banco Sintético
<FID>010
</FI></SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><TRNUID>synthetic-response
<STMTRS><CURDEF>BRL
<BANKACCTFROM><BANKID>010
<ACCTID>000123
<ACCTTYPE>CHECKING
</BANKACCTFROM><BANKTRANLIST><DTSTART>20231201
<DTEND>20250110
<STMTTRN><TRNTYPE>DEBIT
<DTPOSTED>20240104010203[-3:BRT]
<DTUSER>20240103
<TRNAMT>-10.50
<FITID>bank-001
<NAME>Feira &amp; mercado
<MEMO>Descrição sintética
</STMTTRN></BANKTRANLIST><LEDGERBAL><BALAMT>1234.56
<DTASOF>20250110180000
</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;
export const bankOfx = Uint8Array.from(bank, char => char.charCodeAt(0));

export const cardOfx = strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="220"?>
<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS>
<CURDEF>BRL</CURDEF><CCACCTFROM><ACCTID>fake-card</ACCTID></CCACCTFROM>
<BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT</TRNTYPE><TRNAMT>-99.95</TRNAMT>
<DTPOSTED>20250301</DTPOSTED><FITID>card-001</FITID><REFNUM>ref-x</REFNUM>
<MEMO>Peça &amp; revisão &#xE7;</MEMO></STMTTRN></BANKTRANLIST>
<LEDGERBAL><BALAMT>-234.56</BALAMT></LEDGERBAL>
</CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`);

export function financialImportFiles(account) {
  const headers = ["Data", "Descrição", "Valor", "Tipo", "Conta", "Moeda", "Status", "Vencimento"];
  const books = [
    ["xlsx", [["2025-01", "2025-01-03", "Revisão XLSX janeiro", -12.34], ["2025-02", "2025-02-04", "Revisão XLSX fevereiro", -23.45]]],
    ["xls", [["2026-03", "2026-03-02", "Revisão XLS março", -34.56]]],
  ];
  return [
    ...books.map(([format, sheets]) => {
      const book = utils.book_new();
      for (const [sheet, day, description, value] of sheets) {
        const row = [day, description, value, "Despesa", account, "BRL", "Pendente", day];
        const columns = format === "xls" ? [1, 2, 0, 3, 4, 5, 6, 7] : [0, 1, 2, 3, 4, 5, 6, 7];
        utils.book_append_sheet(book, utils.aoa_to_sheet([headers, row].map(cells => columns.map(index => cells[index]))), sheet);
      }
      return ["revisao." + format, new Uint8Array(write(book, { type: "array", bookType: format }))];
    }),
    ["revisao.csv", strToU8(headers.join(";") + "\n2026-11-06;Revisão CSV novembro;-45,67;Despesa;" + account + ";BRL;Pendente;2026-11-06")],
    ["revisao.ofx", bankOfx],
  ];
}
