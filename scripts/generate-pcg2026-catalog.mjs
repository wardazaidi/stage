/**
 * Génère pcgCatalog2026Data.js depuis le plan de comptes ANC (1er janvier 2026).
 * Source : src/lib/comptabilite/data/plan-comptes-anc-2026.txt
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');
const srcTxt = path.join(root, 'src/lib/comptabilite/data/plan-comptes-anc-2026.txt');
const outJs = path.join(root, 'src/lib/comptabilite/pcgCatalog2026Data.js');

const raw = fs.readFileSync(srcTxt, 'utf8');
const lines = raw.split(/\r?\n/);

const skipRe =
  /^page n°|^AUTORITÉ|^Plan de comptes|^Version au|^Le plan de comptes|^CLASSE \d|^-\s*page|^droits et valeurs|^informatiques|^transformations|^61636|^61637|^61638|^6555 Quote|^6511 Redevances|^droits et valeurs similaires|^6516|^6518|^6588 Opérations|^66116|^66117|^6615|^6612|^6611 Intérêts|^6454|^6458|^6453|^6452|^6451|^644 Rémunération|^6414|^6415|^1527|^1526|^1525|^1524|^1523|^1522|^1521|^1518|^1516|^1515|^1514|^1512|^1511|^10131|^10132|^1018 Capital|^1041|^1042|^1043|^1044|^1045|^1061|^1063|^1064|^1068|^16711|^16712|^1673|^1674|^20121|^20122|^2013 Frais|^21511|^21514|^21531|^21534|^2187|^229 Droits|^2618|^2671|^2674|^2675|^2676|^2677|^2678|^2681|^2688|^2718|^2721|^2722|^2741|^2742|^2743|^2748|^2751|^2755|^2761|^2768|^2801|^2805|^2811|^2813|^2815|^2818|^2906|^2910|^2931|^2932|^2941|^2948|^2951|^2961|^2966|^2968|^2971|^2974|^3111|^3121|^3171|^3211|^3221|^3261|^3311|^3351|^3411|^3451|^3511|^3551|^3581|^3711|^3911|^3912|^3917|^3971|^4011|^4017|^4031|^4041|^4081|^4084|^4088|^4091|^4096|^4097|^4098|^4111|^4117|^4131|^4161|^4181|^4188|^4191|^4198|^4211|^4212|^4221|^4246|^4248|^4251|^4271|^4282|^4284|^4286|^4287|^4311|^4312|^4313|^4314|^4318|^4371|^4372|^4373|^4374|^4378|^4382|^4387|^4411|^4417|^4418|^4419|^4421|^4425|^4431|^4438|^4441|^4451|^4452|^4453|^4454|^4455|^4456|^4457|^4458|^4461|^4471|^4481|^4482|^4486|^4487|^4491|^4511|^4551|^4561|^4562|^4563|^4564|^4566|^4567|^4571|^4581|^4621|^4641|^4651|^4671|^4681|^4686|^4687|^4688|^4711|^4712|^4713|^4715|^4716|^4717|^4718|^4719|^4721|^4726|^4728|^4731|^4732|^4733|^4734|^4735|^4736|^4737|^4738|^4739|^4741|^4742|^4746|^4747|^4751|^4752|^4761|^4762|^4768|^4771|^4772|^4778|^4781|^4782|^4786|^4787|^4788|^4861|^4871|^4881|^4886|^4887|^4888|^4911|^4951|^4955|^4957|^4961|^4962|^4965|^4967|^5011|^5021|^5022|^5023|^5081|^5111|^5112|^5113|^5114|^5121|^5124|^5141|^5151|^5161|^5171|^5181|^5188|^5191|^5193|^5198|^5311|^5314|^5321|^5324|^5331|^5334|^5341|^5344|^5351|^5354|^5371|^5372|^5373|^5381|^5382|^5391|^5392|^5393|^5394|^5398|^5801|^5802|^5811|^5812|^5813|^5814|^5815|^5816|^5817|^5818|^5819|^5821|^5822|^5823|^5824|^5825|^5826|^5827|^5828|^5829|^5831|^5832|^5833|^5834|^5835|^5836|^5837|^5838|^5839|^5841|^5842|^5843|^5844|^5845|^5846|^5847|^5848|^5849|^5851|^5852|^5853|^5854|^5855|^5856|^5857|^5858|^5859|^5861|^5862|^5863|^5864|^5865|^5866|^5867|^5868|^5869|^5871|^5872|^5873|^5874|^5875|^5876|^5877|^5878|^5879|^5881|^5882|^5883|^5884|^5885|^5886|^5887|^5888|^5889|^5891|^5892|^5893|^5894|^5895|^5896|^5897|^5898|^5899/i;

/** Lignes de continuation sans n° de compte (texte seul). */
function isContinuation(line) {
  const t = line.trim();
  if (!t) return true;
  if (/^page n°/i.test(t)) return true;
  if (/^-\s*page/i.test(t)) return true;
  if (/^CLASSE \d/i.test(t)) return true;
  return !/^\d/.test(t);
}

const accounts = new Map();

for (let i = 0; i < lines.length; i++) {
  let line = lines[i].trim();
  if (!line || isContinuation(line)) continue;

  const m = line.match(/^(\d{2,8})\s+(.+)$/);
  if (!m) continue;

  let numero = m[1];
  let libelle = m[2].trim();

  // Fusionner les libellés multi-lignes
  while (i + 1 < lines.length) {
    const next = lines[i + 1].trim();
    if (!next || /^page n°|^CLASSE \d|^-\s*page/i.test(next)) break;
    if (/^\d{2,8}\s/.test(next)) break;
    libelle = `${libelle} ${next}`.replace(/\s+/g, ' ').trim();
    i += 1;
  }

  if (libelle.length < 2) continue;
  if (numero.length === 2 && !['10', '11', '12', '13', '14', '15', '16', '17', '18'].includes(numero)) {
    // rubriques 60, 61, 62… sans libellé compte seul — ignorer si pas de sens
    if (/^[1-7]\d$/.test(numero) && libelle.length < 15) continue;
  }

  // Classe 1–7 uniquement
  const classe = numero[0];
  if (!/^[1-7]$/.test(classe)) continue;

  if (!accounts.has(numero) || libelle.length > accounts.get(numero).libelle.length) {
    accounts.set(numero, { numero, libelle });
  }
}

const sorted = [...accounts.values()].sort((a, b) =>
  a.numero.localeCompare(b.numero, 'fr', { numeric: true }),
);

const body = sorted
  .map(({ numero, libelle }) => {
    const esc = libelle.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    return `  ['${numero}', '${esc}'],`;
  })
  .join('\n');

const js = `/**
 * Plan de comptes ANC — version au 1er janvier 2026.
 * Généré par scripts/generate-pcg2026-catalog.mjs — ne pas éditer à la main.
 * @see src/lib/comptabilite/data/plan-comptes-anc-2026.txt
 */
export const PCG_2026_VERSION = '2026-01-01';

/** @type {[string, string][]} [numeroBrut, libelle] */
export const PCG_2026_RAW = [
${body}
];

export const PCG_2026_ACCOUNT_COUNT = ${sorted.length};
`;

fs.writeFileSync(outJs, js, 'utf8');
console.log(`Wrote ${sorted.length} accounts to ${outJs}`);
console.log('6231:', sorted.find((a) => a.numero === '6231'));
