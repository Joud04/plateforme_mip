// 🌍 Liste de pays (nom FR + indicatif téléphonique international).
//    Utilisée par l'onboarding : sélecteur d'indicatif (préfixe téléphone) + champ
//    pays avec auto-complétion (datalist native, aucune dépendance externe).
//    Ordonnée : pays fréquents en tête, puis alphabétique.
export const COUNTRIES = [
  { nom: 'France', iso: 'FR', dial: '+33' },
  { nom: 'Belgique', iso: 'BE', dial: '+32' },
  { nom: 'Suisse', iso: 'CH', dial: '+41' },
  { nom: 'Luxembourg', iso: 'LU', dial: '+352' },
  { nom: 'Canada', iso: 'CA', dial: '+1' },
  { nom: 'Allemagne', iso: 'DE', dial: '+49' },
  { nom: 'Espagne', iso: 'ES', dial: '+34' },
  { nom: 'Italie', iso: 'IT', dial: '+39' },
  { nom: 'Portugal', iso: 'PT', dial: '+351' },
  { nom: 'Royaume-Uni', iso: 'GB', dial: '+44' },
  { nom: 'Pays-Bas', iso: 'NL', dial: '+31' },
  { nom: 'Irlande', iso: 'IE', dial: '+353' },
  { nom: 'Autriche', iso: 'AT', dial: '+43' },
  { nom: 'Danemark', iso: 'DK', dial: '+45' },
  { nom: 'Suède', iso: 'SE', dial: '+46' },
  { nom: 'Norvège', iso: 'NO', dial: '+47' },
  { nom: 'Finlande', iso: 'FI', dial: '+358' },
  { nom: 'Pologne', iso: 'PL', dial: '+48' },
  { nom: 'Grèce', iso: 'GR', dial: '+30' },
  { nom: 'Maroc', iso: 'MA', dial: '+212' },
  { nom: 'Algérie', iso: 'DZ', dial: '+213' },
  { nom: 'Tunisie', iso: 'TN', dial: '+216' },
  { nom: 'Sénégal', iso: 'SN', dial: '+221' },
  { nom: "Côte d'Ivoire", iso: 'CI', dial: '+225' },
  { nom: 'États-Unis', iso: 'US', dial: '+1' },
  { nom: 'Liban', iso: 'LB', dial: '+961' },
  { nom: 'Émirats arabes unis', iso: 'AE', dial: '+971' },
];

// Indicatifs uniques (pour le sélecteur de préfixe téléphonique), dédupliqués.
export const DIAL_CODES = Array.from(
  new Map(COUNTRIES.map((c) => [c.dial, c])).values()
).map((c) => ({ dial: c.dial, iso: c.iso }));
