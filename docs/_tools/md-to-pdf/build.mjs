import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Marked } from 'marked';
import { gfmHeadingId } from 'marked-gfm-heading-id';
import puppeteer from 'puppeteer-core';

const DOCS = 'D:/works/clearing-in/docs';
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const jobs = [
  { md: 'architecture.md', pdf: 'architecture.pdf', footer: 'Kiến trúc hệ thống — Clearing In (v1.3)' },
  { md: 'incoming_payment_master_plan.md', pdf: 'incoming_payment_master_plan.pdf', footer: 'Master Plan v4 — Clearing In' },
  { md: 'roadmap.md', pdf: 'Lo-trinh-Du-an-Clearing-In-tung-ngay.pdf', footer: 'Dự án Clearing In — Lộ trình từng ngày (v4)', roadmap: true },
];

const css = `
@page { size: A4; margin: 16mm 14mm 18mm 14mm; }
* { box-sizing: border-box; }
body { font-family: "Segoe UI", Inter, Arial, sans-serif; font-size: 10pt; line-height: 1.5; color: #1f2430; margin: 0; }
h1 { font-size: 21pt; margin: 0 0 8pt; color: #14181f; }
h2 { font-size: 15pt; color: #2553a0; margin: 22pt 0 8pt; padding-bottom: 3pt; border-bottom: 1.5pt solid #d5deee; break-after: avoid; }
h3 { font-size: 12pt; color: #14181f; margin: 16pt 0 6pt; break-after: avoid; }
h4 { font-size: 10.5pt; margin: 12pt 0 4pt; break-after: avoid; }
p { margin: 5pt 0; }
a { color: #2553a0; text-decoration: none; }
hr { border: 0; border-top: 1pt solid #dfe3ea; margin: 14pt 0; }
ul, ol { margin: 4pt 0; padding-left: 18pt; }
li { margin: 2pt 0; }
blockquote { margin: 8pt 0; padding: 6pt 10pt; background: #eef3fb; border-left: 3pt solid #2553a0; color: #333a48; }
blockquote p { margin: 2pt 0; }
code { font-family: Consolas, "Cascadia Mono", monospace; font-size: 8.8pt; background: #f0f2f5; padding: 0.5pt 2.5pt; border-radius: 2pt; overflow-wrap: anywhere; }
pre { background: #f6f7f9; border: 0.75pt solid #dfe3ea; border-radius: 3pt; padding: 7pt 9pt; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 8pt; line-height: 1.38; }
pre code { background: none; padding: 0; font-size: 8pt; }
table { border-collapse: collapse; width: 100%; margin: 7pt 0; font-size: 8.8pt; }
th, td { border: 0.75pt solid #cfd5df; padding: 3.5pt 5.5pt; vertical-align: top; text-align: left; overflow-wrap: anywhere; }
th { background: #eef1f6; font-weight: 600; }
tr { break-inside: avoid; }
td code, th code { font-size: 8pt; }
th, td:first-child { overflow-wrap: break-word; }
td:first-child code { overflow-wrap: normal; white-space: nowrap; }
img { max-width: 100%; }
pre.mermaid { background: #fff; border: 0; padding: 0; text-align: center; break-inside: avoid; white-space: pre; }
pre.mermaid svg { max-width: 100%; height: auto; max-height: 235mm; }
/* roadmap */
body.roadmap h3 { background: #eaf0fa; border-left: 3pt solid #2553a0; padding: 4pt 8pt; font-size: 10.5pt; margin-top: 12pt; }
body.roadmap h3 + ul { break-before: avoid; }
body.roadmap ul { break-inside: avoid; }
body.roadmap h1:not(:first-of-type) { break-before: page; }
`;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--allow-file-access-from-files'] });
for (const job of jobs) {
  const src = fs.readFileSync(path.join(DOCS, job.md), 'utf8');
  const marked = new Marked({ gfm: true, breaks: true });
  marked.use(gfmHeadingId());
  marked.use({
    renderer: {
      code(code, lang) {
        if (lang === 'mermaid') {
          const esc = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
          return `<pre class="mermaid">${esc}</pre>\n`;
        }
        return false;
      },
    },
  });
  const body = marked.parse(src);
  const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<base href="${pathToFileURL(DOCS + '/').href}">
<title>${job.footer}</title><style>${css}</style></head>
<body class="${job.roadmap ? 'roadmap' : ''}">${body}
<script src="${pathToFileURL(path.join(HERE, 'node_modules/mermaid/dist/mermaid.min.js')).href}"></script>
<script>
  mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'loose',
    themeVariables: { fontFamily: 'Segoe UI, Arial, sans-serif', fontSize: '13px' },
    flowchart: { useMaxWidth: true, htmlLabels: true }, sequence: { useMaxWidth: true }, er: { useMaxWidth: true } });
  window.__errors = [];
  (async () => {
    for (const el of document.querySelectorAll('pre.mermaid')) {
      try { await mermaid.run({ nodes: [el] }); } catch (e) { window.__errors.push(String(e && e.message || e)); }
    }
    window.__done = true;
  })();
</script></body></html>`;
  const htmlPath = path.join(HERE, job.md.replace(/\.md$/, '.html'));
  fs.writeFileSync(htmlPath, html);
  const page = await browser.newPage();
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
  await page.waitForFunction('window.__done === true', { timeout: 120000 });
  const info = await page.evaluate(() => ({
    errors: window.__errors,
    diagrams: document.querySelectorAll('pre.mermaid svg').length,
    blocks: document.querySelectorAll('pre.mermaid').length,
    brokenImgs: [...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute('src')),
    deadAnchors: [...document.querySelectorAll('a[href^="#"]')].map(a => decodeURIComponent(a.getAttribute('href').slice(1))).filter(id => id && !document.getElementById(id)),
  }));
  const out = path.join(HERE, job.pdf);
  await page.pdf({
    path: out, format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font-family:Segoe UI,Arial;font-size:7pt;color:#777;padding:0 14mm;display:flex;justify-content:space-between;"><span>${job.footer}</span><span>Trang <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    margin: { top: '16mm', bottom: '18mm', left: '14mm', right: '14mm' },
  });
  await page.close();
  try {
    fs.copyFileSync(out, path.join(DOCS, job.pdf));
  } catch (err) {
    console.warn(`Could not copy ${job.pdf} to ${DOCS}:`, err.message);
  }
  console.log(job.pdf, JSON.stringify(info), fs.statSync(out).size);
}
await browser.close();
