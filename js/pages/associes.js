// associes.js

document.addEventListener('DOMContentLoaded', function() {
    const annulerBtn = document.getElementById('annuler');
    const form = document.getElementById('associes-form');
    const messageDiv = document.getElementById('message');
    const nomInput = document.getElementById('nom');
    const partInput = document.getElementById('part');

    let associes = JSON.parse(localStorage.getItem('associes') || '[]');
    let associeIdEnCours = null; // null = nouvel associé, sinon = édition
    let autoSaveTimer = null;

    // Migration : ajoute un id unique aux anciens associés si absent
    let migration = false;
    associes = associes.map(a => {
        if (!a.id) {
            migration = true;
            return { ...a, id: Date.now() + Math.random() };
        }
        return a;
    });
    if (migration) {
        localStorage.setItem('associes', JSON.stringify(associes));
    }

    function afficherMessage(texte, estErreur) {
        if (!messageDiv) return;
        messageDiv.textContent = texte;
        messageDiv.style.color = estErreur ? '#b91c1c' : '#15803d';
        messageDiv.style.fontWeight = '500';
    }

    function chargerAssocies() {
        const raw = localStorage.getItem('associes');
        associes = raw ? JSON.parse(raw) : [];
    }

    function sauvegarderAssocies() {
        localStorage.setItem('associes', JSON.stringify(associes));
    }

    function validerFormulaire() {
        const nom = nomInput ? nomInput.value.trim() : '';
        const part = partInput ? parseFloat(partInput.value, 10) : NaN;

        if (!nom) {
            afficherMessage('Veuillez saisir le nom de l\'associé.', true);
            return null;
        }
        if (isNaN(part) || part < 0 || part > 100) {
            afficherMessage('La part doit être un nombre entre 0 et 100.', true);
            return null;
        }
        return { nom, part };
    }

    function handleSubmit(e) {
        e.preventDefault();
        const donnees = validerFormulaire();
        if (!donnees) return;

        chargerAssocies();

        if (associeIdEnCours) {
            // Mise à jour d'un associé existant
            const index = associes.findIndex(a => a.id === associeIdEnCours);
            if (index !== -1) {
                associes[index] = { ...associes[index], nom: donnees.nom, part: donnees.part };
                sauvegarderAssocies();
                afficherMessage('Associé mis à jour.', false);
            }
            associeIdEnCours = null;
        } else {
            // Nouvel associé
            const nouvelAssocie = {
                id: Date.now() + Math.random(),
                nom: donnees.nom,
                part: donnees.part
            };
            associes.push(nouvelAssocie);
            sauvegarderAssocies();
            afficherMessage('Associé enregistré.', false);
        }

        form.reset();
    }

    if (form) {
        form.addEventListener('submit', handleSubmit);
    }

    function triggerAutoSave() {
        if (autoSaveTimer) clearTimeout(autoSaveTimer);
        autoSaveTimer = setTimeout(function() {
            if (!form) return;
            const donnees = validerFormulaire();
            if (!donnees) return;
            chargerAssocies();
            if (associeIdEnCours) {
                const index = associes.findIndex(a => a.id === associeIdEnCours);
                if (index !== -1) {
                    associes[index] = { ...associes[index], nom: donnees.nom, part: donnees.part };
                }
            } else {
                const nouvelAssocie = {
                    id: Date.now() + Math.random(),
                    nom: donnees.nom,
                    part: donnees.part
                };
                associes.push(nouvelAssocie);
                associeIdEnCours = nouvelAssocie.id;
            }
            sauvegarderAssocies();
            afficherMessage('Auto-save effectué.', false);
        }, 400);
    }

    if (nomInput) nomInput.addEventListener('input', triggerAutoSave);
    if (partInput) partInput.addEventListener('input', triggerAutoSave);

    if (annulerBtn && form) {
        annulerBtn.addEventListener('click', function() {
            form.reset();
            associeIdEnCours = null;
            if (messageDiv) messageDiv.textContent = '';
        });
    }
});
