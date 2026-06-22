import{aL as $,bh as p}from"./main-CEmgANyJ.js";import{e as d}from"./messagerieHub-D6-UBc2r.js";const k=new Set(["ma_societe_credentials","ma_societe_user_created","workspace_assignment","acces_externe","imports_identifiants"]);function f(e){var i;return((i=p[e])==null?void 0:i.title)||e||"Module"}function _(e){var t;const i=String(e||"").trim();if(!i)return"";const n=$(i);return n?String(((t=n.dirigeant)==null?void 0:t.email)||n.email||n.username||"").trim():""}function g(e){const i=String(e||"").trim();if(!i)return"";const n=$(i);if(!n)return i;const t=n.dirigeant||n;return`${t.prenom||""} ${t.nom||""}`.trim()||String(n.username||i).trim()}function b(e,i=null){const n=(e==null?void 0:e.metadata)||{},t=String(n.kind||"").trim();if(!t||!k.has(t))return null;const o=e.destinataire_admin_id||e.destinataire_compte_id||n.targetUserId||"",u=_(o),l=g(o);let r="general",c=!1,s="notifications";return t==="ma_societe_credentials"?(r="credentials",c=!0,s="utilisateursMaSociete"):t==="ma_societe_user_created"?(r="compte_cree",s="utilisateursMaSociete"):t==="workspace_assignment"?(r="workspace",s="workspaceAssignment"):t==="imports_identifiants"?(r="identifiants",s="importsEnAttente"):t==="acces_externe"&&(r="acces",s="accesExterne"),d({kind:r,moduleId:s,moduleLabel:f(s),to:u,toUserId:o,toLabel:l,subject:e.title||"Message FINAXIS",body:e.message||"",sensitive:c,societeId:e.societe_id||null,societeLabel:e.societe_nom||null,notificationId:(i==null?void 0:i.id)||null,dedupKey:e.dedup_key?`notif:${e.dedup_key}`:void 0,metadata:{...n,source:"notification"}})}function x({targetUserId:e,newUsername:i,newPassword:n=null,societeId:t=null,societeLabel:o="",actorLabel:u=""}){const l=_(e),r=g(e),c=o?` — société « ${o} »`:"",s=String(i||"").trim(),a=n!=null&&String(n).length>=8,m=a?String(n):"",S=a?`Accès de connexion régénérés${c}`:`Identifiant de connexion modifié${c}`,M=a?`Bonjour,

Vos identifiants de connexion ont été régénérés${c}.

Identifiant : ${s}
Mot de passe : ${m}

${u?`Action par : ${u}

`:""}Conservez ces informations en lieu sûr.

— FINAXIS`:`Bonjour,

Votre identifiant de connexion a été mis à jour${c}.

Nouvel identifiant : ${s}

Le mot de passe n’a pas été modifié.

${u?`Action par : ${u}

`:""}— FINAXIS`;return d({kind:"credentials",moduleId:"utilisateursMaSociete",moduleLabel:f("utilisateursMaSociete"),to:l,toUserId:e,toLabel:r,subject:S,body:M,sensitive:a,societeId:t,societeLabel:o,dedupKey:`creds:${e}:${s}:${a?"pwd":"user"}`,metadata:{kind:"ma_societe_credentials",targetUserId:e}})}function F({moduleId:e,kind:i="module",to:n="",toUserId:t="",toLabel:o="",subject:u,body:l,societeId:r=null,societeLabel:c="",sensitive:s=!1,dedupKey:a,metadata:m={}}){return d({kind:i,moduleId:e,moduleLabel:f(e),to:n||_(t),toUserId:t,toLabel:o||g(t),subject:u,body:l,sensitive:s,societeId:r,societeLabel:c,dedupKey:a,metadata:m})}export{x as enqueueMessagerieCredentials,F as enqueueMessagerieFromModule,b as tryEnqueueMessagerieFromNotification};
