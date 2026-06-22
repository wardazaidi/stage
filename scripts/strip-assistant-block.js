const fs = require('fs');
const p = require('path').join(__dirname, '../js/dashboard/dashboard.js');
let s = fs.readFileSync(p, 'utf8');
const needleStart = '// ============================================\r\n// ASSISTANT DE PARAMÉTRAGE AU DASHBOARD';
let i = s.indexOf(needleStart);
if (i < 0) i = s.indexOf('// ============================================\n// ASSISTANT DE PARAMÉTRAGE AU DASHBOARD');
const endMarker = '/** Même logique que le timer header';
const j = s.indexOf(endMarker);
if (i < 0 || j < 0) {
  console.error('markers not found', i, j);
  process.exit(1);
}
const rep = `if (typeof window !== 'undefined') {
    window.fermerBandeauInfo = fermerBandeauInfo;
    window.afficherBandeauInfo = afficherBandeauInfo;
    window.verifierEtBloquerSiDonneesBaseManquantes = verifierEtBloquerSiDonneesBaseManquantes;
    window.validerDonneesBaseSociete = validerDonneesBaseSociete;
}

document.addEventListener('DOMContentLoaded', function() {
    setTimeout(() => {
        if (typeof initBandeauInfoButtons === 'function') initBandeauInfoButtons();
    }, 500);
});

`;
s = s.slice(0, i) + rep + s.slice(j);
fs.writeFileSync(p, s);
console.log('stripped assistant block, bytes removed:', j - i);
