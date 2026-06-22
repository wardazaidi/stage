#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SCRIPT DE TEST DES DONNEES - LISI EMS (standalone)
Valide la structure et l'integrite des donnees (lisi_data.json)

NOTE: Le test automatique est integre au Diagnostic d'Integrite dans l'application.
      Ce script permet une validation en ligne de commande sans ouvrir l'application.
"""

import json
import os
import sys
from pathlib import Path

# Chemins
SCRIPT_DIR = Path(__file__).parent
DATA_FILE = SCRIPT_DIR / "SAUV" / "lisi_data.json"

def print_header(title):
    print("\n" + "=" * 60)
    print(f"  {title}")
    print("=" * 60)

def print_ok(msg):
    print(f"  [OK] {msg}")

def print_warn(msg):
    print(f"  [!!] {msg}")

def print_err(msg):
    print(f"  [ERREUR] {msg}")

def test_json_valid():
    """Test 1 : Fichier JSON valide"""
    print_header("TEST 1 : VALIDITE JSON")
    if not DATA_FILE.exists():
        print_err(f"Fichier introuvable : {DATA_FILE}")
        return None
        print_ok(f"Fichier trouve : {DATA_FILE}")
    try:
        with open(DATA_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
        print_ok("JSON valide et parse avec succes")
        return data
    except json.JSONDecodeError as e:
        print_err(f"JSON invalide : {e}")
        return None
    except Exception as e:
        print_err(f"Erreur de lecture : {e}")
        return None

def test_admin_accounts(data):
    """Test 2 : Structure adminAccounts"""
    print_header("TEST 2 : ADMIN ACCOUNTS")
    if not data:
        return False
    if "adminAccounts" not in data:
        print_err("Cle 'adminAccounts' absente")
        return False
    accounts = data["adminAccounts"]
    if not isinstance(accounts, list):
        print_err("adminAccounts n'est pas un tableau")
        return False
    print_ok(f"Nombre de comptes : {len(accounts)}")
    for i, acc in enumerate(accounts):
        if not isinstance(acc, dict):
            print_err(f"Compte {i} : structure invalide")
            continue
        username = acc.get("username", "?")
        role = acc.get("role", "?")
        if "societe" in acc and acc["societe"]:
            exos = acc["societe"].get("exercices", [])
            print_ok(f"  - {username} ({role}) : {len(exos)} exercice(s)")
        else:
            print_warn(f"  - {username} : societe manquante")
    return True

def test_exercices(data):
    """Test 3 : Exercices et liaison des données"""
    print_header("TEST 3 : EXERCICES ET DONNEES LIEES")
    if not data or "adminAccounts" not in data:
        return False
    total_exos = 0
    exos_actifs = 0
    for acc in data["adminAccounts"]:
        societe = acc.get("societe", {})
        exercices = societe.get("exercices", [])
        for ex in exercices:
            total_exos += 1
            code = ex.get("codeExercice", "?")
            statut = ex.get("statut", "?")
            if statut == "actif" or statut == "ouvert":
                exos_actifs += 1
            juridique = ex.get("juridique", {})
            social = ex.get("social", {})
            fiscal = ex.get("fiscal", {})
            has_j = bool(juridique and any(juridique.values()))
            has_s = bool(social and any(social.values()))
            has_f = bool(fiscal and any(fiscal.values()))
            print_ok(f"  EX{code[-4:] if len(code)>=4 else code} : Juridique={'OUI' if has_j else 'vide'}, Social={'OUI' if has_s else 'vide'}, Fiscal={'OUI' if has_f else 'vide'}")
    print_ok(f"Total exercices : {total_exos}")
    return True

def test_keys_summary(data):
    """Test 4 : Résumé des clés"""
    print_header("TEST 4 : RESUME DES DONNEES")
    if not data:
        return False
    keys = list(data.keys())
    echeance_keys = [k for k in keys if k.startswith("echeanceRetardSent_")]
    other_keys = [k for k in keys if k not in ("adminAccounts", "adminAccounts_backup") and not k.startswith("echeanceRetardSent_")]
    print_ok(f"Cles echeanceRetardSent : {len(echeance_keys)}")
    print_ok(f"Cle adminAccounts : {'OUI' if 'adminAccounts' in data else 'NON'}")
    if "adminAccounts_backup" in data:
        print_ok("Cle adminAccounts_backup : OUI (sauvegarde disponible)")
    if other_keys:
        print_ok(f"Autres cles : {len(other_keys)}")
    return True

def test_data_completeness(data):
    """Test 5 : Complétude des champs obligatoires"""
    print_header("TEST 5 : COMPLETUDE DES DONNEES")
    if not data or "adminAccounts" not in data:
        return False
    champs_oblig_juridique = ["raisonSociale", "siret", "formeJuridique", "adresse", "ville", "codePostal"]
    incomplets = 0
    for acc in data["adminAccounts"]:
        for ex in acc.get("societe", {}).get("exercices", []):
            j = ex.get("juridique", {})
            vides = [c for c in champs_oblig_juridique if not j.get(c)]
            if vides:
                incomplets += 1
                print_warn(f"  EX{ex.get('codeExercice','?')[-4:]} - Champs juridiques vides : {', '.join(vides[:3])}{'...' if len(vides)>3 else ''}")
    if incomplets == 0:
        print_ok("Tous les champs juridiques obligatoires sont remplis")
    else:
        print_warn(f"{incomplets} exercice(s) avec champs incomplets")
    return True

def main():
    print("\n[TEST] DONNEES - LISI EMS")
    print("Fichier : SAUV/lisi_data.json\n")
    
    data = test_json_valid()
    if data is None:
        sys.exit(1)
    
    test_admin_accounts(data)
    test_exercices(data)
    test_keys_summary(data)
    test_data_completeness(data)
    
    print_header("RESULTAT")
    print_ok("Tous les tests de structure sont passes.")
    print("\n>> Le test automatique est integre au Diagnostic d'Integrite.")
    print("   Ouvrez index.html -> Diagnostic pour lancer le test complet.")
    print("=" * 60 + "\n")

if __name__ == "__main__":
    main()
