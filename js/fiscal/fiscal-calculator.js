/**
 * ============================================
 * 🧮 FISCAL CALCULATOR - VERSION 2.0.0
 * Calculatrice fiscale avec outils de calcul automatique
 * ============================================
 */

class FiscalCalculator {
    constructor() {
        this.version = '2.0.0';
        
        // Taux TVA 2025
        this.tvaRates = {
            'normal': 20.0,      // Taux normal
            'intermediaire': 10.0, // Taux intermédiaire
            'reduit': 5.5,       // Taux réduit
            'super-reduit': 2.1  // Taux super réduit
        };

        // Taux IS 2025
        this.isRates = {
            'standard': 25.0,    // Taux standard
            'reduit': 15.0       // Taux réduit (PME ≤ 42 500€)
        };
        
        // Seuil PME pour taux réduit
        this.pmeSeuil = 42500;

        // Taux IR 2025 (tranches)
        this.irTranches = [
            { min: 0, max: 11294, rate: 0 },
            { min: 11294, max: 28797, rate: 11 },
            { min: 28797, max: 82341, rate: 30 },
            { min: 82341, max: 177106, rate: 41 },
            { min: 177106, max: Infinity, rate: 45 }
        ];

        // Charges sociales (approximatives)
        this.socialCharges = {
            'patronales': 0.25,  // ~25% du salaire brut
            'salariales': 0.23   // ~23% du salaire brut
        };

        console.log('✅ FiscalCalculator initialisé');
    }

    /**
     * Formater un nombre avec séparateurs
     */
    formatNumber(num) {
        if (num === null || num === undefined || isNaN(num)) return '0,00';
        return new Intl.NumberFormat('fr-FR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(num);
    }

    /**
     * Parser un nombre depuis une chaîne
     */
    parseNumber(str) {
        if (!str) return 0;
        const cleaned = String(str).replace(/\s/g, '').replace(',', '.');
        const num = parseFloat(cleaned);
        return isNaN(num) ? 0 : num;
    }

    /**
     * Calculer la TVA
     */
    calculateTVA(ht, taux = 'normal') {
        const rate = typeof taux === 'string' ? (this.tvaRates[taux] || 20.0) : taux;
        const htAmount = this.parseNumber(ht);
        const tva = (htAmount * rate) / 100;
        const ttc = htAmount + tva;

        return {
            ht: htAmount,
            taux: rate,
            tva: tva,
            ttc: ttc,
            breakdown: {
                ht: this.formatNumber(htAmount),
                taux: rate + '%',
                tva: this.formatNumber(tva),
                ttc: this.formatNumber(ttc)
            }
        };
    }

    /**
     * Calculer le HT depuis le TTC
     */
    calculateHTFromTTC(ttc, taux = 'normal') {
        const rate = typeof taux === 'string' ? (this.tvaRates[taux] || 20.0) : taux;
        const ttcAmount = this.parseNumber(ttc);
        const ht = ttcAmount / (1 + rate / 100);
        const tva = ttcAmount - ht;

        return {
            ht: ht,
            taux: rate,
            tva: tva,
            ttc: ttcAmount,
            breakdown: {
                ht: this.formatNumber(ht),
                taux: rate + '%',
                tva: this.formatNumber(tva),
                ttc: this.formatNumber(ttcAmount)
            }
        };
    }

    /**
     * Calculer l'Impôt sur les Sociétés (IS)
     */
    calculateIS(benefice, isPME = false) {
        const beneficeAmount = this.parseNumber(benefice);
        
        if (beneficeAmount <= 0) {
            return {
                benefice: 0,
                is: 0,
                taux: 0,
                breakdown: {
                    benefice: this.formatNumber(0),
                    taux: '0%',
                    is: this.formatNumber(0),
                    net: this.formatNumber(0)
                }
            };
        }

        let taux, is;
        let part1Base = 0, part1IS = 0, part2Base = 0, part2IS = 0;
        let hasDecomposition = false;
        
        if (isPME && beneficeAmount <= this.pmeSeuil) {
            // Taux réduit pour PME (≤ 42 500€)
            taux = this.isRates.reduit;
            part1Base = beneficeAmount;
            part1IS = (part1Base * taux) / 100;
            is = part1IS;
            hasDecomposition = true;
        } else if (isPME && beneficeAmount > this.pmeSeuil) {
            // Taux progressif PME - Décomposition en deux tranches
            part1Base = this.pmeSeuil; // Première tranche : jusqu'à 42 500€
            part1IS = part1Base * this.isRates.reduit / 100;
            
            part2Base = beneficeAmount - this.pmeSeuil; // Deuxième tranche : au-delà de 42 500€
            part2IS = part2Base * this.isRates.standard / 100;
            
            is = part1IS + part2IS;
            taux = (is / beneficeAmount) * 100;
            hasDecomposition = true;
        } else {
            // Taux standard
            taux = this.isRates.standard;
            part2Base = beneficeAmount;
            part2IS = (part2Base * taux) / 100;
            is = part2IS;
        }

        const net = beneficeAmount - is;

        return {
            benefice: beneficeAmount,
            is: is,
            taux: taux,
            net: net,
            hasDecomposition: hasDecomposition,
            part1Base: part1Base,
            part1IS: part1IS,
            part1Taux: isPME && beneficeAmount > 0 ? this.isRates.reduit : 0,
            part2Base: part2Base,
            part2IS: part2IS,
            part2Taux: (isPME && beneficeAmount > this.pmeSeuil) || !isPME ? this.isRates.standard : 0,
            breakdown: {
                benefice: this.formatNumber(beneficeAmount),
                taux: taux.toFixed(2) + '%',
                is: this.formatNumber(is),
                net: this.formatNumber(net)
            }
        };
    }

    /**
     * Calculer l'Impôt sur le Revenu (IR)
     */
    calculateIR(revenuImposable, parts = 1) {
        const revenu = this.parseNumber(revenuImposable);
        const quotientFamilial = revenu / parts;

        if (quotientFamilial <= 0) {
            return {
                revenu: 0,
                parts: parts,
                quotientFamilial: 0,
                ir: 0,
                tauxMoyen: 0,
                breakdown: {
                    revenu: this.formatNumber(0),
                    parts: parts,
                    quotientFamilial: this.formatNumber(0),
                    ir: this.formatNumber(0),
                    tauxMoyen: '0%',
                    net: this.formatNumber(0)
                }
            };
        }

        let ir = 0;
        let reste = quotientFamilial;

        for (const tranche of this.irTranches) {
            if (reste <= 0) break;

            const base = Math.min(reste, tranche.max - tranche.min);
            ir += (base * tranche.rate) / 100;
            reste -= base;
        }

        // Multiplier par le nombre de parts
        ir = ir * parts;
        const tauxMoyen = revenu > 0 ? (ir / revenu) * 100 : 0;
        const net = revenu - ir;

        return {
            revenu: revenu,
            parts: parts,
            quotientFamilial: quotientFamilial,
            ir: ir,
            tauxMoyen: tauxMoyen,
            net: net,
            breakdown: {
                revenu: this.formatNumber(revenu),
                parts: parts,
                quotientFamilial: this.formatNumber(quotientFamilial),
                ir: this.formatNumber(ir),
                tauxMoyen: tauxMoyen.toFixed(2) + '%',
                net: this.formatNumber(net)
            }
        };
    }

    /**
     * Calculer les charges sociales
     */
    calculateSocialCharges(salaireBrut, type = 'total') {
        const brut = this.parseNumber(salaireBrut);
        
        const patronales = brut * this.socialCharges.patronales;
        const salariales = brut * this.socialCharges.salariales;
        const total = patronales + salariales;
        const net = brut - salariales;
        const coutTotal = brut + patronales;

        return {
            brut: brut,
            patronales: patronales,
            salariales: salariales,
            total: total,
            net: net,
            coutTotal: coutTotal,
            breakdown: {
                brut: this.formatNumber(brut),
                patronales: this.formatNumber(patronales),
                salariales: this.formatNumber(salariales),
                total: this.formatNumber(total),
                net: this.formatNumber(net),
                coutTotal: this.formatNumber(coutTotal)
            }
        };
    }

    /**
     * Simuler un scénario fiscal complet
     */
    simulateScenario(scenario) {
        const ca = this.parseNumber(scenario.ca || 0);
        const charges = this.parseNumber(scenario.charges || 0);
        const benefice = ca - charges;

        // TVA
        const tva = this.calculateTVA(ca, scenario.tauxTVA || 'normal');

        // IS ou IR selon le type
        let impot;
        if (scenario.typeImpot === 'IS') {
            impot = this.calculateIS(benefice, scenario.isPME || false);
        } else {
            const parts = parseFloat(scenario.parts) || 1;
            impot = this.calculateIR(benefice, parts);
        }

        // Charges sociales si salaires
        let social = null;
        if (scenario.salairesBruts) {
            const salaires = this.parseNumber(scenario.salairesBruts);
            social = this.calculateSocialCharges(salaires);
        }

        const montantImpot = scenario.typeImpot === 'IS' ? impot.is : impot.ir;
        return {
            ca: ca,
            charges: charges,
            benefice: benefice,
            tva: tva,
            impot: impot,
            social: social,
            resultatNet: benefice - montantImpot - (social ? social.total : 0)
        };
    }

    /**
     * Générer le HTML de la vue Calculatrice Fiscale
     */
    generateCalculatorViewHTML() {
        return `
            <!-- En-tête -->
            <div class="fiscal-calc-header" style="background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 50%, #a855f7 100%); padding: 28px 32px; border-radius: 20px; margin-bottom: 32px; box-shadow: 0 10px 40px rgba(79, 70, 229, 0.25); color: white; position: relative; overflow: hidden;">
                <div style="position: absolute; top: -60px; right: -60px; width: 220px; height: 220px; background: rgba(255,255,255,0.08); border-radius: 50%;"></div>
                <div style="position: absolute; bottom: -40px; left: -40px; width: 180px; height: 180px; background: rgba(255,255,255,0.06); border-radius: 50%;"></div>
                <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 20px; position: relative; z-index: 1;">
                    <div style="display: flex; align-items: center; gap: 20px;">
                        <div style="width: 64px; height: 64px; background: rgba(255,255,255,0.2); border-radius: 16px; display: flex; align-items: center; justify-content: center; font-size: 32px; backdrop-filter: blur(8px);">🧮</div>
                        <div>
                            <h3 style="margin: 0 0 6px 0; font-size: 26px; font-weight: 800; text-shadow: 0 2px 4px rgba(0,0,0,0.1);">Calculatrice Fiscale</h3>
                            <p style="margin: 0; font-size: 14px; opacity: 0.95;">TVA, IS, IR et charges sociales — calculs automatiques</p>
                        </div>
                    </div>
                    <span style="background: rgba(255,255,255,0.2); padding: 8px 14px; border-radius: 12px; font-size: 13px; font-weight: 600;">Taux 2025</span>
                </div>
            </div>

            <!-- Navigation interne -->
            <nav id="fiscalCalcNav" class="fiscal-calc-nav" style="position: sticky; top: 0; z-index: 100; width: 100%; margin-bottom: 28px; padding: 14px 20px; background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%); border-radius: 16px; box-shadow: 0 4px 20px rgba(0,0,0,0.06); border: 1px solid rgba(99, 102, 241, 0.12); backdrop-filter: blur(10px); box-sizing: border-box;">
                <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px; justify-content: center; width: 100%;">
                    <a href="#fiscal-section-tva" class="fiscal-nav-link" data-section="fiscal-section-tva" style="display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 12px; font-size: 13px; font-weight: 600; color: #1e40af; background: rgba(59, 130, 246, 0.1); border: 1px solid rgba(59, 130, 246, 0.25); text-decoration: none; transition: all 0.2s ease;">💰 TVA</a>
                    <a href="#fiscal-section-is" class="fiscal-nav-link" data-section="fiscal-section-is" style="display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 12px; font-size: 13px; font-weight: 600; color: #065f46; background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.25); text-decoration: none; transition: all 0.2s ease;">🏢 IS</a>
                    <a href="#fiscal-section-ir" class="fiscal-nav-link" data-section="fiscal-section-ir" style="display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 12px; font-size: 13px; font-weight: 600; color: #92400e; background: rgba(245, 158, 11, 0.1); border: 1px solid rgba(245, 158, 11, 0.25); text-decoration: none; transition: all 0.2s ease;">👤 IR</a>
                    <a href="#fiscal-section-social" class="fiscal-nav-link" data-section="fiscal-section-social" style="display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 12px; font-size: 13px; font-weight: 600; color: #991b1b; background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.25); text-decoration: none; transition: all 0.2s ease;">👷 Charges</a>
                    <a href="#fiscal-section-scenario" class="fiscal-nav-link" data-section="fiscal-section-scenario" style="display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 12px; font-size: 13px; font-weight: 600; color: #5b21b6; background: rgba(139, 92, 246, 0.1); border: 1px solid rgba(139, 92, 246, 0.25); text-decoration: none; transition: all 0.2s ease;">📊 Simulateur</a>
                    <a href="#fiscal-section-references" class="fiscal-nav-link" data-section="fiscal-section-references" style="display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 12px; font-size: 13px; font-weight: 600; color: #4f46e5; background: rgba(99, 102, 241, 0.1); border: 1px solid rgba(99, 102, 241, 0.25); text-decoration: none; transition: all 0.2s ease;">ℹ️ Références</a>
                </div>
            </nav>

            <!-- Conteneur des vues (une vue visible à la fois) -->
            <div id="fiscal-views-container" style="min-height: 320px; width: 100%;">
                <!-- Vue TVA -->
                <div id="fiscal-section-tva" class="fiscal-section fiscal-view fiscal-view-active" style="display: block; width: 100%;">
                <div class="card fiscal-calc-card" style="border: none; border-radius: 16px; box-shadow: 0 4px 20px rgba(59, 130, 246, 0.12); overflow: hidden; border-top: 4px solid #3b82f6;">
                    <div class="card-header" style="background: linear-gradient(135deg, rgba(59, 130, 246, 0.08) 0%, rgba(37, 99, 235, 0.06) 100%); padding: 20px 24px; border-bottom: 1px solid rgba(59, 130, 246, 0.15);">
                        <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700; color: #1e40af;">
                            <span style="font-size: 28px;">💰</span>
                            <span>Calculateur TVA</span>
                        </h4>
                    </div>
                    <div class="card-body" style="padding: 24px;">
                        <div style="display: grid; gap: 16px;">
                            <div>
                                <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Mode de calcul</label>
                                <select id="tvaMode" class="form-input" onchange="fiscalCalculator.updateTVACalculation()" style="width: 100%;">
                                    <option value="HT">Depuis le montant HT</option>
                                    <option value="TTC">Depuis le montant TTC</option>
                                </select>
                            </div>
                            <div id="tvaInputHTWrap">
                                <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Montant HT (€)</label>
                                <input type="text" id="tvaHT" class="form-input" placeholder="0,00" oninput="fiscalCalculator.updateTVACalculation()" style="width: 100%;">
                            </div>
                            <div id="tvaInputTTCWrap" style="display: none;">
                                <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Montant TTC (€)</label>
                                <input type="text" id="tvaTTC" class="form-input" placeholder="0,00" oninput="fiscalCalculator.updateTVACalculation()" style="width: 100%;">
                            </div>
                            <div>
                                <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Taux TVA</label>
                                <select id="tvaTaux" class="form-input" onchange="fiscalCalculator.updateTVACalculation()" style="width: 100%;">
                                    <option value="normal">Normal (20%)</option>
                                    <option value="intermediaire">Intermédiaire (10%)</option>
                                    <option value="reduit">Réduit (5,5%)</option>
                                    <option value="super-reduit">Super réduit (2,1%)</option>
                                </select>
                            </div>
                            <div id="tvaResult" style="padding: 20px; background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%); border-radius: 12px; border: 1px solid rgba(59, 130, 246, 0.2); min-height: 80px;">
                                <div class="tva-result-placeholder" style="font-size: 13px; color: var(--text-secondary);">Saisissez un montant pour voir le résultat</div>
                            </div>
                        </div>
                    </div>
                </div>
                </div>

                <!-- Vue IS -->
                <div id="fiscal-section-is" class="fiscal-section fiscal-view" style="display: none; width: 100%;">
                <div class="card fiscal-calc-card" style="border: none; border-radius: 16px; box-shadow: 0 4px 20px rgba(16, 185, 129, 0.12); overflow: hidden; border-top: 4px solid #10b981;">
                    <div class="card-header" style="background: linear-gradient(135deg, rgba(16, 185, 129, 0.08) 0%, rgba(5, 150, 105, 0.06) 100%); padding: 20px 24px; border-bottom: 1px solid rgba(16, 185, 129, 0.15);">
                        <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700; color: #065f46;">
                            <span style="font-size: 28px;">🏢</span>
                            <span>Calculateur IS</span>
                        </h4>
                    </div>
                    <div class="card-body" style="padding: 24px;">
                        <div style="display: grid; gap: 16px;">
                            <div>
                                <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Bénéfice imposable (€)</label>
                                <input type="text" id="isBenefice" class="form-input" placeholder="0,00" oninput="fiscalCalculator.updateISCalculation()" style="width: 100%;">
                            </div>
                            <label style="display: flex; align-items: center; gap: 10px; cursor: pointer; padding: 12px; background: #f0fdf4; border-radius: 10px; border: 1px solid #bbf7d0;">
                                <input type="checkbox" id="isPME" onchange="fiscalCalculator.updateISCalculation()">
                                <span style="font-size: 13px; color: #166534;">PME (taux 15% si bénéfice ≤ 42 500 €)</span>
                            </label>
                            <div id="isResult" style="padding: 20px; background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%); border-radius: 12px; border: 1px solid rgba(16, 185, 129, 0.2); min-height: 80px;">
                                <div class="is-result-placeholder" style="font-size: 13px; color: var(--text-secondary);">Saisissez un bénéfice pour voir le résultat</div>
                            </div>
                        </div>
                    </div>
                </div>
                </div>

                <!-- Vue IR -->
                <div id="fiscal-section-ir" class="fiscal-section fiscal-view" style="display: none; width: 100%;">
                <div class="card fiscal-calc-card" style="border: none; border-radius: 16px; box-shadow: 0 4px 20px rgba(245, 158, 11, 0.12); overflow: hidden; border-top: 4px solid #f59e0b;">
                    <div class="card-header" style="background: linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(217, 119, 6, 0.06) 100%); padding: 20px 24px; border-bottom: 1px solid rgba(245, 158, 11, 0.15);">
                        <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700; color: #92400e;">
                            <span style="font-size: 28px;">👤</span>
                            <span>Calculateur IR</span>
                        </h4>
                    </div>
                    <div class="card-body" style="padding: 24px;">
                        <div style="display: grid; gap: 16px;">
                            <div>
                                <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Revenu imposable (€)</label>
                                <input type="text" id="irRevenu" class="form-input" placeholder="0,00" oninput="fiscalCalculator.updateIRCalculation()" style="width: 100%;">
                            </div>
                            <div>
                                <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Nombre de parts</label>
                                <input type="number" id="irParts" class="form-input" value="1" min="0.5" step="0.5" oninput="fiscalCalculator.updateIRCalculation()" style="width: 100%;">
                            </div>
                            <div id="irResult" style="padding: 20px; background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%); border-radius: 12px; border: 1px solid rgba(245, 158, 11, 0.2); min-height: 80px;">
                                <div class="ir-result-placeholder" style="font-size: 13px; color: var(--text-secondary);">Saisissez un revenu pour voir le résultat</div>
                            </div>
                        </div>
                    </div>
                </div>
                </div>

                <!-- Vue Charges Sociales -->
                <div id="fiscal-section-social" class="fiscal-section fiscal-view" style="display: none; width: 100%;">
                <div class="card fiscal-calc-card" style="border: none; border-radius: 16px; box-shadow: 0 4px 20px rgba(239, 68, 68, 0.12); overflow: hidden; border-top: 4px solid #ef4444;">
                    <div class="card-header" style="background: linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(220, 38, 38, 0.06) 100%); padding: 20px 24px; border-bottom: 1px solid rgba(239, 68, 68, 0.15);">
                        <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700; color: #991b1b;">
                            <span style="font-size: 28px;">👷</span>
                            <span>Charges Sociales</span>
                        </h4>
                    </div>
                    <div class="card-body" style="padding: 24px;">
                        <div style="display: grid; gap: 16px;">
                            <div>
                                <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Salaire brut (€)</label>
                                <input type="text" id="socialBrut" class="form-input" placeholder="0,00" oninput="fiscalCalculator.updateSocialCalculation()" style="width: 100%;">
                            </div>
                            <div id="socialResult" style="padding: 20px; background: linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%); border-radius: 12px; border: 1px solid rgba(239, 68, 68, 0.2); min-height: 80px;">
                                <div class="social-result-placeholder" style="font-size: 13px; color: var(--text-secondary);">Saisissez un salaire brut pour voir le résultat</div>
                            </div>
                        </div>
                    </div>
                </div>
                </div>

                <!-- Vue Simulateur -->
                <div id="fiscal-section-scenario" class="fiscal-section fiscal-view" style="display: none; width: 100%;">
                <div class="card fiscal-calc-card" style="border: none; border-radius: 16px; box-shadow: 0 4px 20px rgba(139, 92, 246, 0.12); overflow: hidden; border-top: 4px solid #8b5cf6;">
                <div class="card-header" style="background: linear-gradient(135deg, rgba(139, 92, 246, 0.08) 0%, rgba(124, 58, 237, 0.06) 100%); padding: 20px 24px; border-bottom: 1px solid rgba(139, 92, 246, 0.15);">
                    <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700; color: #5b21b6;">
                        <span style="font-size: 28px;">📊</span>
                        <span>Simulateur de Scénario Fiscal</span>
                    </h4>
                </div>
                <div class="card-body" style="padding: 24px;">
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Chiffre d'affaires (€)</label>
                            <input type="text" id="scenarioCA" class="form-input" placeholder="0,00" oninput="fiscalCalculator.updateScenario()" style="width: 100%;">
                        </div>
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Charges (€)</label>
                            <input type="text" id="scenarioCharges" class="form-input" placeholder="0,00" oninput="fiscalCalculator.updateScenario()" style="width: 100%;">
                        </div>
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Type d'impôt</label>
                            <select id="scenarioTypeImpot" class="form-input" onchange="fiscalCalculator.updateScenario(); fiscalCalculator.toggleScenarioParts();" style="width: 100%;">
                                <option value="IS">IS - Impôt sur les Sociétés</option>
                                <option value="IR">IR - Impôt sur le Revenu</option>
                            </select>
                        </div>
                        <div id="scenarioPartsWrap" style="display: none;">
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Parts (IR)</label>
                            <input type="number" id="scenarioParts" class="form-input" value="1" min="0.5" step="0.5" oninput="fiscalCalculator.updateScenario()" style="width: 100%;">
                        </div>
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">Salaires bruts (€)</label>
                            <input type="text" id="scenarioSalaires" class="form-input" placeholder="0,00" oninput="fiscalCalculator.updateScenario()" style="width: 100%;">
                        </div>
                    </div>
                    <div id="scenarioResult" style="padding: 24px; background: linear-gradient(135deg, #f5f3ff 0%, #ede9fe 100%); border-radius: 12px; border: 1px solid rgba(139, 92, 246, 0.2); min-height: 100px;">
                        <div class="scenario-result-placeholder" style="font-size: 13px; color: var(--text-secondary);">Saisissez un chiffre d'affaires pour lancer la simulation</div>
                    </div>
                </div>
                </div>
                </div>

                <!-- Vue Références 2025 -->
                <div id="fiscal-section-references" class="fiscal-section fiscal-view" style="display: none; width: 100%;">
                <details class="card" style="border: 1px solid var(--border-color); border-radius: 16px; overflow: hidden;">
                <summary style="padding: 20px 24px; background: linear-gradient(135deg, rgba(99, 102, 241, 0.06) 0%, rgba(139, 92, 246, 0.06) 100%); cursor: pointer; font-weight: 700; font-size: 16px; display: flex; align-items: center; gap: 10px; list-style: none;">
                    <span style="font-size: 20px;">ℹ️</span>
                    <span>Références des taux 2025</span>
                </summary>
                <div style="padding: 24px; border-top: 1px solid var(--border-color);">
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 24px;">
                        <div style="padding: 16px; background: #eff6ff; border-radius: 12px; border-left: 4px solid #3b82f6;">
                            <div style="font-weight: 700; margin-bottom: 10px; color: #1e40af;">💰 TVA</div>
                            <ul style="margin: 0; padding-left: 18px; font-size: 13px; color: var(--text-secondary); line-height: 2;">
                                <li>Normal : 20%</li>
                                <li>Intermédiaire : 10%</li>
                                <li>Réduit : 5,5%</li>
                                <li>Super réduit : 2,1%</li>
                            </ul>
                        </div>
                        <div style="padding: 16px; background: #f0fdf4; border-radius: 12px; border-left: 4px solid #10b981;">
                            <div style="font-weight: 700; margin-bottom: 10px; color: #065f46;">🏢 IS</div>
                            <ul style="margin: 0; padding-left: 18px; font-size: 13px; color: var(--text-secondary); line-height: 2;">
                                <li>Standard : 25%</li>
                                <li>Réduit PME : 15%</li>
                                <li>Seuil PME : 42 500 €</li>
                            </ul>
                        </div>
                        <div style="padding: 16px; background: #fffbeb; border-radius: 12px; border-left: 4px solid #f59e0b;">
                            <div style="font-weight: 700; margin-bottom: 10px; color: #92400e;">👤 IR</div>
                            <ul style="margin: 0; padding-left: 18px; font-size: 13px; color: var(--text-secondary); line-height: 2;">
                                <li>Calcul par tranches</li>
                                <li>Quotient familial</li>
                                <li>Taux de 0 % à 45 %</li>
                            </ul>
                        </div>
                    </div>
                </div>
            </details>
                </div>
            </div>
        `;
    }

    /**
     * Afficher ou masquer le champ Parts du simulateur selon le type d'impôt
     */
    toggleScenarioParts() {
        const typeSelect = document.getElementById('scenarioTypeImpot');
        const partsWrap = document.getElementById('scenarioPartsWrap');
        if (!typeSelect || !partsWrap) return;
        partsWrap.style.display = typeSelect.value === 'IR' ? 'block' : 'none';
    }

    /**
     * Mettre à jour le calcul TVA (mode HT ou TTC)
     */
    updateTVACalculation() {
        const modeSelect = document.getElementById('tvaMode');
        const htInput = document.getElementById('tvaHT');
        const ttcInput = document.getElementById('tvaTTC');
        const tauxSelect = document.getElementById('tvaTaux');
        const resultDiv = document.getElementById('tvaResult');
        const htWrap = document.getElementById('tvaInputHTWrap');
        const ttcWrap = document.getElementById('tvaInputTTCWrap');

        if (!resultDiv || !tauxSelect) return;

        const mode = (modeSelect && modeSelect.value) || 'HT';
        if (htWrap) htWrap.style.display = mode === 'HT' ? 'block' : 'none';
        if (ttcWrap) ttcWrap.style.display = mode === 'TTC' ? 'block' : 'none';

        const montant = mode === 'HT' ? (htInput && htInput.value) : (ttcInput && ttcInput.value);
        if (!montant || this.parseNumber(montant) === 0) {
            resultDiv.innerHTML = '<div class="tva-result-placeholder" style="font-size: 13px; color: var(--text-secondary);">Saisissez un montant pour voir le résultat</div>';
            return;
        }

        const result = mode === 'HT' ? this.calculateTVA(montant, tauxSelect.value) : this.calculateHTFromTTC(montant, tauxSelect.value);

        resultDiv.innerHTML = `
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px;">
                <div>
                    <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">HT</div>
                    <div style="font-size: 20px; font-weight: 700; color: var(--text-primary);">${result.breakdown.ht} €</div>
                </div>
                <div>
                    <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">TVA (${result.breakdown.taux})</div>
                    <div style="font-size: 20px; font-weight: 700; color: #3b82f6;">${result.breakdown.tva} €</div>
                </div>
                <div style="grid-column: 1 / -1; padding-top: 14px; border-top: 2px solid rgba(59, 130, 246, 0.25);">
                    <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">TTC</div>
                    <div style="font-size: 24px; font-weight: 700; color: #10b981;">${result.breakdown.ttc} €</div>
                </div>
            </div>
        `;
    }

    /**
     * Mettre à jour le calcul IS
     */
    updateISCalculation() {
        const beneficeInput = document.getElementById('isBenefice');
        const pmeCheckbox = document.getElementById('isPME');
        const resultDiv = document.getElementById('isResult');

        if (!beneficeInput || !pmeCheckbox || !resultDiv) return;

        const benefice = beneficeInput.value;
        const isPME = pmeCheckbox.checked;

        if (!benefice || this.parseNumber(benefice) === 0) {
            resultDiv.innerHTML = '<div class="is-result-placeholder" style="font-size: 13px; color: var(--text-secondary);">Saisissez un bénéfice pour voir le résultat</div>';
            return;
        }

        const result = this.calculateIS(benefice, isPME);

        let decompositionHTML = '';
        
        if (result.hasDecomposition && isPME) {
            // Afficher la décomposition en deux tranches
            decompositionHTML = `
                <div style="padding: 16px; background: #f0f9ff; border-radius: 8px; border-left: 4px solid #3b82f6; margin-bottom: 12px;">
                    <div style="font-size: 12px; font-weight: 600; color: #1e40af; margin-bottom: 12px; text-transform: uppercase;">
                        📊 Décomposition du calcul
                    </div>
                    ${result.part1Base > 0 ? `
                        <div style="margin-bottom: 12px; padding-bottom: 12px; border-bottom: 1px solid #bfdbfe;">
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                <span style="font-size: 12px; color: var(--text-secondary);">1ère tranche (≤ ${this.formatNumber(this.pmeSeuil)} €)</span>
                                <span style="font-size: 12px; font-weight: 600; color: #10b981;">${result.part1Taux}%</span>
                            </div>
                            <div style="display: flex; justify-content: space-between; align-items: center;">
                                <span style="font-size: 14px; color: var(--text-primary);">Base: ${this.formatNumber(result.part1Base)} €</span>
                                <span style="font-size: 14px; font-weight: 700; color: #3b82f6;">IS: ${this.formatNumber(result.part1IS)} €</span>
                            </div>
                        </div>
                    ` : ''}
                    ${result.part2Base > 0 ? `
                        <div>
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                <span style="font-size: 12px; color: var(--text-secondary);">2ème tranche (> ${this.formatNumber(this.pmeSeuil)} €)</span>
                                <span style="font-size: 12px; font-weight: 600; color: #ef4444;">${result.part2Taux}%</span>
                            </div>
                            <div style="display: flex; justify-content: space-between; align-items: center;">
                                <span style="font-size: 14px; color: var(--text-primary);">Base: ${this.formatNumber(result.part2Base)} €</span>
                                <span style="font-size: 14px; font-weight: 700; color: #ef4444;">IS: ${this.formatNumber(result.part2IS)} €</span>
                            </div>
                        </div>
                    ` : ''}
                </div>
            `;
        }

        resultDiv.innerHTML = `
            <div style="display: grid; gap: 12px;">
                <div>
                    <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Bénéfice</div>
                    <div style="font-size: 18px; font-weight: 700; color: var(--text-primary);">${result.breakdown.benefice} €</div>
                </div>
                ${decompositionHTML}
                <div style="padding-top: 12px; border-top: 2px solid var(--border-color);">
                    <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Impôt sur les Sociétés (Total)</div>
                    <div style="font-size: 24px; font-weight: 700; color: #ef4444;">${result.breakdown.is} €</div>
                </div>
                <div>
                    <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Bénéfice net après IS</div>
                    <div style="font-size: 20px; font-weight: 700; color: #10b981;">${result.breakdown.net} €</div>
                </div>
            </div>
        `;
    }

    /**
     * Mettre à jour le calcul IR
     */
    updateIRCalculation() {
        const revenuInput = document.getElementById('irRevenu');
        const partsInput = document.getElementById('irParts');
        const resultDiv = document.getElementById('irResult');

        if (!revenuInput || !partsInput || !resultDiv) return;

        const revenu = revenuInput.value;
        const parts = parseFloat(partsInput.value) || 1;

        if (!revenu || this.parseNumber(revenu) === 0) {
            resultDiv.innerHTML = '<div class="ir-result-placeholder" style="font-size: 13px; color: var(--text-secondary);">Saisissez un revenu pour voir le résultat</div>';
            return;
        }

        const result = this.calculateIR(revenu, parts);

        resultDiv.innerHTML = `
            <div style="display: grid; gap: 12px;">
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                    <div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Revenu imposable</div>
                        <div style="font-size: 18px; font-weight: 700; color: var(--text-primary);">${result.breakdown.revenu} €</div>
                    </div>
                    <div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Quotient familial</div>
                        <div style="font-size: 18px; font-weight: 700; color: #f59e0b;">${result.breakdown.quotientFamilial} €</div>
                    </div>
                </div>
                <div style="padding-top: 12px; border-top: 2px solid var(--border-color);">
                    <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Impôt sur le Revenu (${result.breakdown.tauxMoyen})</div>
                    <div style="font-size: 24px; font-weight: 700; color: #ef4444;">${result.breakdown.ir} €</div>
                </div>
                <div>
                    <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Revenu net après IR</div>
                    <div style="font-size: 20px; font-weight: 700; color: #10b981;">${result.breakdown.net} €</div>
                </div>
            </div>
        `;
    }

    /**
     * Mettre à jour le calcul des charges sociales
     */
    updateSocialCalculation() {
        const brutInput = document.getElementById('socialBrut');
        const resultDiv = document.getElementById('socialResult');

        if (!brutInput || !resultDiv) return;

        const brut = brutInput.value;

        if (!brut || this.parseNumber(brut) === 0) {
            resultDiv.style.display = 'none';
            return;
        }

        const result = this.calculateSocialCharges(brut);

        resultDiv.innerHTML = `
            <div style="display: grid; gap: 12px;">
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                    <div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Salaire brut</div>
                        <div style="font-size: 18px; font-weight: 700; color: var(--text-primary);">${result.breakdown.brut} €</div>
                    </div>
                    <div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Salaire net</div>
                        <div style="font-size: 18px; font-weight: 700; color: #10b981;">${result.breakdown.net} €</div>
                    </div>
                </div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
                    <div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Charges patronales</div>
                        <div style="font-size: 16px; font-weight: 700; color: #ef4444;">${result.breakdown.patronales} €</div>
                    </div>
                    <div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Charges salariales</div>
                        <div style="font-size: 16px; font-weight: 700; color: #f59e0b;">${result.breakdown.salariales} €</div>
                    </div>
                </div>
                <div style="padding-top: 12px; border-top: 2px solid var(--border-color);">
                    <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Coût total employeur</div>
                    <div style="font-size: 24px; font-weight: 700; color: #3b82f6;">${result.breakdown.coutTotal} €</div>
                </div>
            </div>
        `;
    }

    /**
     * Mettre à jour le simulateur de scénario
     */
    updateScenario() {
        const caInput = document.getElementById('scenarioCA');
        const chargesInput = document.getElementById('scenarioCharges');
        const typeImpotSelect = document.getElementById('scenarioTypeImpot');
        const salairesInput = document.getElementById('scenarioSalaires');
        const resultDiv = document.getElementById('scenarioResult');

        if (!caInput || !chargesInput || !typeImpotSelect || !resultDiv) return;

        const scenario = {
            ca: caInput.value,
            charges: chargesInput.value,
            typeImpot: typeImpotSelect.value,
            salairesBruts: salairesInput?.value || 0
        };

        if (!scenario.ca || this.parseNumber(scenario.ca) === 0) {
            resultDiv.style.display = 'none';
            return;
        }

        const result = this.simulateScenario(scenario);

        resultDiv.innerHTML = `
            <div style="display: grid; gap: 16px;">
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px;">
                    <div style="padding: 12px; background: white; border-radius: 8px;">
                        <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">CA</div>
                        <div style="font-size: 18px; font-weight: 700; color: var(--text-primary);">${this.formatNumber(result.ca)} €</div>
                    </div>
                    <div style="padding: 12px; background: white; border-radius: 8px;">
                        <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Charges</div>
                        <div style="font-size: 18px; font-weight: 700; color: #ef4444;">${this.formatNumber(result.charges)} €</div>
                    </div>
                    <div style="padding: 12px; background: white; border-radius: 8px;">
                        <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Bénéfice</div>
                        <div style="font-size: 18px; font-weight: 700; color: #10b981;">${this.formatNumber(result.benefice)} €</div>
                    </div>
                    <div style="padding: 12px; background: white; border-radius: 8px;">
                        <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Impôt (${scenario.typeImpot})</div>
                        <div style="font-size: 18px; font-weight: 700; color: #f59e0b;">${this.formatNumber(scenario.typeImpot === 'IS' ? result.impot.is : result.impot.ir)} €</div>
                    </div>
                </div>
                <div style="padding: 16px; background: linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(5, 150, 105, 0.1) 100%); border-radius: 8px; border: 2px solid rgba(16, 185, 129, 0.2);">
                    <div style="font-size: 13px; color: var(--text-secondary); margin-bottom: 8px;">Résultat net après impôts</div>
                    <div style="font-size: 32px; font-weight: 700; color: #10b981;">${this.formatNumber(result.resultatNet)} €</div>
                </div>
            </div>
        `;
    }

    /**
     * Initialiser les événements de la vue (dont la navigation interne)
     */
    initCalculatorViewEvents() {
        this.toggleScenarioParts();
        this.initFiscalNav();
    }

    /**
     * Initialiser la navigation : un clic affiche uniquement la vue du simulateur correspondant
     */
    initFiscalNav() {
        const links = document.querySelectorAll('.fiscal-nav-link');
        const views = document.querySelectorAll('.fiscal-section.fiscal-view');

        if (!links.length || !views.length) return;

        const showView = (sectionId) => {
            views.forEach(v => {
                const active = v.id === sectionId;
                v.style.display = active ? 'block' : 'none';
                v.classList.toggle('fiscal-view-active', active);
            });
            links.forEach(l => {
                l.classList.toggle('fiscal-nav-active', (l.getAttribute('data-section') || l.getAttribute('href')?.slice(1)) === sectionId);
            });
            if (sectionId === 'fiscal-section-references') {
                const details = document.querySelector('#fiscal-section-references details');
                if (details) details.setAttribute('open', 'open');
            }
        };

        links.forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const id = link.getAttribute('data-section') || link.getAttribute('href')?.slice(1);
                if (id) showView(id);
            });
        });

        showView('fiscal-section-tva');
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const fiscalCalculator = new FiscalCalculator();
window.fiscalCalculator = fiscalCalculator;

console.log('✅ FiscalCalculator prêt');



