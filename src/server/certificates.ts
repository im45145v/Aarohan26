import { randomBytes } from "node:crypto";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export function createVerifyCode() {
  return randomBytes(18).toString("base64url").toUpperCase();
}

export async function createCertificatePdf(input: {
  name: string;
  eventTitle: string;
  kind: "participation" | "winner";
  rank?: number;
  verifyCode: string;
}) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([842, 595]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const navy = rgb(0.09, 0.04, 0.2);
  const accent = rgb(0.13, 0.32, 0.82);

  page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: rgb(1, 1, 1) });
  page.drawRectangle({ x: 36, y: 36, width: 770, height: 523, borderWidth: 2, borderColor: accent });
  page.drawText("AAROHAN26", { x: 62, y: 500, size: 24, font: bold, color: accent });
  page.drawText(input.kind === "winner" ? "CERTIFICATE OF ACHIEVEMENT" : "CERTIFICATE OF PARTICIPATION", {
    x: 421,
    y: 440,
    size: 24,
    font: bold,
    color: navy,
  });
  page.drawText("This certificate is awarded to", { x: 421, y: 390, size: 13, font: regular, color: navy });
  page.drawText(input.name.slice(0, 80), { x: 421, y: 340, size: 26, font: bold, color: accent });
  page.drawText(input.kind === "winner" && input.rank
    ? `for securing Rank ${input.rank} in`
    : "for participating in", { x: 421, y: 290, size: 13, font: regular, color: navy });
  page.drawText(input.eventTitle.slice(0, 80), { x: 421, y: 250, size: 18, font: bold, color: navy });
  page.drawText(`Verify at: /verify/${input.verifyCode}`, { x: 62, y: 70, size: 9, font: regular, color: navy });
  return pdf.save();
}
