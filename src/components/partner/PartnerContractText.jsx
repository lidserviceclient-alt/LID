import { jsPDF } from "jspdf";
import {
  CONTRACT_ANNEXES,
  CONTRACT_ARTICLES,
  CONTRACT_EFFECTIVE_DATE,
  CONTRACT_PARTIES,
  CONTRACT_TITLE,
  CONTRACT_VERSION,
} from "@/assets/data/partnerContract.js";

/** Texte officiel du contrat (rendu à partir de assets/data/partnerContract.js). */
export default function PartnerContractText({ className = "" }) {
  return (
    <div className={`space-y-4 font-serif leading-relaxed ${className}`}>
      <h2 className="text-center font-bold text-neutral-900 text-sm">{CONTRACT_TITLE}</h2>
      <p className="text-center text-[11px] text-neutral-400">
        Version {CONTRACT_VERSION} - en vigueur au {CONTRACT_EFFECTIVE_DATE}
      </p>
      {CONTRACT_PARTIES.map((p, i) => (
        <p key={i} className={p.kind === "intro" ? "font-bold" : p.kind === "alias" ? "italic" : ""}>{p.text}</p>
      ))}
      {CONTRACT_ARTICLES.map((article) => (
        <section key={article.id} id={article.id} className="space-y-1.5">
          <h3 className="font-bold text-neutral-900">Article {article.number} : {article.title}</h3>
          {article.paragraphs.map((p, i) => (
            <p key={i}>{p.ref ? <strong>{p.ref} : </strong> : null}{p.text}</p>
          ))}
        </section>
      ))}
      <section className="space-y-1.5">
        <h3 className="font-bold text-neutral-900">ANNEXES</h3>
        <ul className="space-y-1">
          {CONTRACT_ANNEXES.map((a) => (
            <li key={a.id}>
              <a href={a.href} target="_blank" rel="noreferrer" className="text-[#6aa200] underline">{a.label}</a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const escapeHtml = (value) =>
  `${value}`.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** Impression navigateur (ou « Enregistrer en PDF ») dans une fenêtre dédiée, sans le chrome du site. */
export function printPartnerContract() {
  const parts = CONTRACT_PARTIES.map((p) => `<p class="${p.kind}">${escapeHtml(p.text)}</p>`).join("");
  const articles = CONTRACT_ARTICLES.map((a) => `
    <h3>Article ${a.number} : ${escapeHtml(a.title)}</h3>
    ${a.paragraphs.map((p) => `<p>${p.ref ? `<strong>${escapeHtml(p.ref)} : </strong>` : ""}${escapeHtml(p.text)}</p>`).join("")}`).join("");
  const annexes = CONTRACT_ANNEXES.map((a) => `<li>${escapeHtml(a.label)}</li>`).join("");
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(CONTRACT_TITLE)} - v${escapeHtml(CONTRACT_VERSION)}</title>
<style>body{font-family:Georgia,serif;font-size:12pt;line-height:1.5;margin:2cm;color:#111}h1{text-align:center;font-size:15pt}
h3{font-size:12pt;margin:18px 0 4px}.meta{text-align:center;color:#666;font-size:10pt}.intro{font-weight:bold}.alias{font-style:italic}</style></head>
<body><h1>${escapeHtml(CONTRACT_TITLE)}</h1><p class="meta">Version ${escapeHtml(CONTRACT_VERSION)} - en vigueur au ${escapeHtml(CONTRACT_EFFECTIVE_DATE)}</p>
${parts}${articles}<h3>ANNEXES</h3><ul>${annexes}</ul></body></html>`;
  const win = window.open("", "_blank");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  win.print();
  return true;
}

/** Téléchargement PDF du texte officiel (jsPDF, police Helvetica). */
export function downloadPartnerContractPdf() {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const marginX = 48;
  const maxWidth = 595 - marginX * 2;
  let y = 64;
  const write = (text, { bold = false, size = 10, gap = 8 } = {}) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(text, maxWidth);
    for (const line of lines) {
      if (y > 780) {
        doc.addPage();
        y = 64;
      }
      doc.text(line, marginX, y);
      y += size + 4;
    }
    y += gap;
  };
  write(CONTRACT_TITLE, { bold: true, size: 14, gap: 2 });
  write(`Version ${CONTRACT_VERSION} - en vigueur au ${CONTRACT_EFFECTIVE_DATE}`, { size: 9, gap: 14 });
  CONTRACT_PARTIES.forEach((p) => write(p.text, { bold: p.kind === "intro" }));
  CONTRACT_ARTICLES.forEach((a) => {
    write(`Article ${a.number} : ${a.title}`, { bold: true, size: 11, gap: 4 });
    a.paragraphs.forEach((p) => write(`${p.ref ? `${p.ref} : ` : ""}${p.text}`));
  });
  write("ANNEXES", { bold: true, size: 11, gap: 4 });
  CONTRACT_ANNEXES.forEach((a) => write(a.label, { gap: 2 }));
  doc.save(`contrat-partenaire-lid-v${CONTRACT_VERSION}.pdf`);
}
