#!/bin/sh
# Regenera o Word da documentação depois de mudar algum .md em docs/.
#
#   cd scripts/documentacao && npm install && npm run gerar
#
# Os diagramas (blocos ```mermaid dos .md) viram PNG com o mermaid-cli, que usa um Chromium. Sem Chromium
# baixado pelo Puppeteer, aponte um instalado: PUPPETEER_EXECUTABLE_PATH=/caminho/do/chrome npm run gerar
set -eu
AQUI="$(cd "$(dirname "$0")" && pwd)"
DOCS="$AQUI/../../docs"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# um .mmd por bloco mermaid: <arquivo>-<n>.mmd, na ordem em que aparecem
node -e '
const fs = require("fs"), path = require("path");
const [docs, tmp] = process.argv.slice(1);
for (const f of fs.readdirSync(docs).filter((x) => x.endsWith(".md"))) {
  const blocos = [...fs.readFileSync(path.join(docs, f), "utf8").matchAll(/```mermaid\n([\s\S]*?)```/g)];
  blocos.forEach((b, i) => fs.writeFileSync(path.join(tmp, `${f.slice(0, -3)}-${i + 1}.mmd`), b[1]));
}' "$DOCS" "$TMP"

echo "{\"args\":[\"--no-sandbox\"]${PUPPETEER_EXECUTABLE_PATH:+,\"executablePath\":\"$PUPPETEER_EXECUTABLE_PATH\"}}" > "$TMP/puppeteer.json"
for f in "$TMP"/*.mmd; do
  npx mmdc -q -p "$TMP/puppeteer.json" -c "$AQUI/mermaid.json" -i "$f" -o "${f%.mmd}.png" -s 2 -b white
done

node "$AQUI/gerar-docx.js" "$DOCS" "$TMP" "$DOCS/Documentacao-Memorial-Dom-Bosco.docx"

# tira as entradas de pasta do ZIP: o Word já recusou arquivos com elas ao abrir por serviços de coedição
python3 - "$DOCS/Documentacao-Memorial-Dom-Bosco.docx" <<'PY'
import sys, zipfile, shutil, tempfile
origem = sys.argv[1]
with zipfile.ZipFile(origem) as z, tempfile.NamedTemporaryFile(delete=False, suffix=".docx") as t:
    with zipfile.ZipFile(t, "w", zipfile.ZIP_DEFLATED) as novo:
        for item in z.infolist():
            if not item.filename.endswith("/"):
                novo.writestr(item, z.read(item.filename))
shutil.move(t.name, origem)
PY
echo "docs/Documentacao-Memorial-Dom-Bosco.docx atualizado."
