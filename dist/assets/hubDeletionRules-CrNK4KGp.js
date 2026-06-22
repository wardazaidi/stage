const e=10;function i(n){const t=Number(n);return Number.isFinite(t)&&t>10}function E(n){const t=String(n??"").trim().slice(0,10);return/^\d{4}-\d{2}-\d{2}$/.test(t)?t:""}export{e as H,E as d,i};
