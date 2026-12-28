// A single paid integration check. Only a synthetic, one-page workout is sent.
import express from "express";
import { once } from "node:events";
import { SarvamAIClient } from "sarvamai";
import { addDocument } from "../document.mjs";
import { setTimeout as wait } from "node:timers/promises";

function samplePage() {
  const stream =
    "BT /F1 16 Tf 60 730 Td (Exercise               Sets     Reps    Load     Rest) Tj 0 -32 Td (Push-ups                 2        8                  30 s) Tj 0 -32 Td (Barbell squat           2       10       20 kg     30 s) Tj ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ];
  let doc = "%PDF-1.4\n";
  const indexes = [];
  objs.forEach((obj, i) => {
    indexes.push(String(doc.length).padStart(10, "0") + " 00000 n \n");
    doc += i + 1 + " 0 obj\n" + obj + "\nendobj\n";
  });
  const offset = doc.length;
  return (
    doc +
    "xref\n0 6\n0000000000 65535 f \n" +
    indexes.join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
    offset +
    "\n%%EOF\n"
  );
}
const key = process.env.SARVAM_API_KEY?.trim();
if (!key) throw Error("No configured key. Skipping Document AI.");
const app = express();
app.use(express.json({ limit: "12kb" }));
addDocument(app, new SarvamAIClient({ apiSubscriptionKey: key }), {}, key);
app.use((err, req, res, next) => {
  console.error(
    "Document provider status",
    Number(err.statusCode) || "unknown",
  );
  res.sendStatus(502);
});
const server = app.listen(0, "127.0.0.1");
try {
  await once(server, "listening");
  const endpoint =
    "http://127.0.0.1:" + server.address().port + "/api/document";
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/pdf; lang=en-IN" },
    body: samplePage(),
  });
  if (res.status !== 202) throw Error("Upload returned " + res.status);
  const { ticket } = await res.json();
  let rows;
  for (let i = 0; i < 25; i++) {
    await wait(4000);
    const status = await fetch(endpoint + "/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket }),
    });
    if (status.status === 202) continue;
    if (!status.ok) throw Error("Processing returned " + status.status);
    rows = (await status.json()).rows;
    break;
  }
  if (!rows) throw Error("No result after 25 checks.");
  console.log(
    "Synthetic extraction",
    rows.length,
    "rows",
    rows.map((r) => r.uncertain.length),
    "uncertain fields per row",
  );
  if (
    rows.length !== 2 ||
    rows[0].exercise.toLowerCase() !== "push-ups" ||
    rows[1].exercise.toLowerCase() !== "barbell squat" ||
    rows.some((r) => r.sets !== "2") ||
    rows[0].reps !== "8" ||
    rows[1].reps !== "10" ||
    !/^20\s*kg$/i.test(rows[1].load)
  )
    throw Error("Check extraction against synthetic page.");
  console.log("Confirmed both movements, sets, reps and explicit kg.");
} finally {
  server.close();
}
