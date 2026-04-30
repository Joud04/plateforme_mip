# Propositions de fonctionnalités — My Implant Passport

Audit de l'existant et propositions pour transformer la plateforme en **logiciel de suivi médical complet** (au-delà de la traçabilité d'implant).

Date du document : 2026-04-30

---

## 1. Ce qui est déjà fait

État au moment de cette analyse, après les ajouts récents.

### Sécurité & comptes
- Authentification JWT avec middleware côté serveur
- Rôles : Docteur / Patient / Admin (déterminés par `f_sysdoctor` / `f_syspatient` dans `users`)
- Filtrage strict côté backend (un docteur ne voit que ses patients, un patient que son dossier)
- Reset password par email (Nodemailer)
- Code unique d'activation pour les patients (sécurise l'inscription)
- Suspension de compte par l'admin
- CORS restreint, JWT secret obligatoire dans `.env`
- Uploads protégés par auth (token en query string ou header)

### Gestion des patients (docteur / admin)
- CRUD complet : créer / lister / détail / modifier / supprimer
- Liaison patient ↔ docteur via `patient_allx_doctor`
- Détail patient avec historique d'implants
- Sélection multiple de documents + export ZIP

### Implants & traçabilité
- Catalogue d'implants global (admin gère)
- Stock par cabinet (filtré par `f_sysdoctor` sur `implant_allx_stock`)
- Registre de traçabilité (poses + lots + péremption)
- Upload de documents PDF (certificat de lot, fiche de pose…)
- Export PDF du registre de traçabilité (jsPDF)
- Bon de commande PDF auto pour les produits en stock critique / rupture
- Scanner fonctionnel (par EAN14, référence ou n° de lot)

### Dashboard
- KPIs : patients suivis, biomatériaux, stock critique, traçabilité
- Graphique des poses sur 12 mois (Recharts)
- Top 5 des références d'implants posés
- Alerte stock cliquable

### Espace patient
- Portail dédié (pas de sidebar docteur)
- Bandeau de bienvenue + 4 KPIs santé
- Profil + médecin référent
- Passeport implantaire + carte PDF téléchargeable
- Mes documents avec sélection multiple + ZIP
- Conseils & ressources (articles)

### Administration
- Liste utilisateurs + statut actif/suspendu
- CRUD catalogue d'implants
- Endpoints articles & tickets (UI admin à compléter)

### Communication
- Articles / best practices (table + page liste + détail)
- Tickets / feedback (table + page utilisateur)
- Notifications email automatiques au patient lors d'un upload de document

---

## 2. Ce qui manque pour être un logiciel de suivi médical complet

Hiérarchisé par **criticité métier**.

### 🔴 Tier 1 — Indispensable

Sans ces blocs, le produit reste un outil de traçabilité administrative, pas un dossier médical.

#### M1. Anamnèse / antécédents médicaux

**Description** : pour chaque patient, stocker et afficher :
- **Allergies** (en particulier anesthésiques type lidocaïne, pénicilline) — bloquant pour soins dentaires
- Traitements en cours (anticoagulants → contre-indication chirurgicale)
- Pathologies (diabète mal équilibré, hypertension, immunodépression)
- Antécédents chirurgicaux et dentaires
- Habitudes (tabagisme, bruxisme, …)

**Pourquoi critique** : un cabinet qui ne stocke pas ces infos est en faute professionnelle. C'est la raison numéro 1 d'avoir un logiciel médical plutôt qu'un Excel.

**Implémentation type** :
- Nouvelle table `patient_medical_history` (1-1 avec patients) ou colonnes JSON
- Section dédiée dans `PatientDetail.jsx` avec édition inline
- Affichage en bandeau d'alerte rouge sur la fiche patient si allergie critique

**Effort** : moyen (1 migration + 2 endpoints + 1 page)

---

#### M2. Agenda / Rendez-vous

**Description** : planifier des visites avec un patient.
- Vue calendrier jour / semaine / mois
- Statut : confirmé, annulé, reporté, terminé, no-show
- Type de RDV : consultation, pose, contrôle, urgence
- Durée prévue
- Notes de pré-visite
- Lien optionnel vers une consultation / un implant posé

**Pourquoi critique** : la prise de RDV est la brique centrale d'un cabinet. Tout l'écosystème de suivi tourne autour.

**Implémentation type** :
- Table `appointments` (id, patient_id, doctor_id, datetime_start, duration_min, type, status, notes)
- Page `/agenda` avec composant calendrier (React Big Calendar ou FullCalendar)
- Création / édition / suppression / drag-and-drop
- Filtre par docteur, par type
- Export iCal optionnel

**Effort** : gros (1 migration + 5 endpoints + 1 grosse page + librairie calendrier)

---

#### M3. Notes de consultation

**Description** : à chaque visite, le praticien saisit :
- Motif de consultation
- Observations cliniques (examen, symptômes)
- Diagnostic
- Plan de traitement décidé
- Acte réalisé / suite donnée

Format **structuré** (champs distincts) plutôt que prose libre, pour pouvoir requêter et afficher l'historique proprement.

**Pourquoi critique** : un dossier médical sans notes n'est pas un dossier médical.

**Implémentation type** :
- Table `consultations` (id, patient_id, doctor_id, datetime, motif, observations, diagnostic, plan, acte)
- Lien optionnel vers `appointments` et `patient_allx_implant`
- Section dans `PatientDetail.jsx` : timeline chronologique des consultations
- Édition inline ou modale

**Effort** : moyen (1 migration + 4 endpoints + 1 section UI)

---

#### M4. Ordonnances PDF

**Description** : le praticien rédige une ordonnance (antibiotique post-implant, antalgique, antiseptique buccal) et génère un PDF formaté à présenter au pharmacien.

**Implémentation type** :
- Table `prescriptions` (lien vers patient + doctor + datetime + items JSON)
- Page de saisie : recherche médicaments dans une liste (BDD locale ou via API publique BCB / Vidal — payant)
- Génération PDF avec en-tête cabinet, identité praticien, signature/tampon
- Disponible côté patient dans son portail (téléchargement)

**Effort** : moyen (sans BDD médicaments) à gros (avec)

---

#### M5. Audit log

**Description** : journaliser toutes les actions sensibles :
- Qui a consulté quel dossier patient (et quand)
- Qui a modifié / supprimé une donnée
- Qui s'est connecté / déconnecté

**Pourquoi critique** : exigence réglementaire HDS / RGPD pour un logiciel manipulant des données de santé.

**Implémentation type** :
- Table `audit_log` (id, user_id, action, entity_type, entity_id, datetime, ip)
- Middleware Express qui logge automatiquement les routes sensibles
- Page `/admin/audit` pour consultation (filtres, export CSV)
- Rétention 5 ans minimum (recommandation HAS)

**Effort** : moyen (middleware + 1 migration + 1 page admin)

---

### 🟠 Tier 2 — Vraiment utile, attendu par les praticiens

#### M6. Plan de traitement

Une suite d'actes planifiés avec coût, durée, statut (à faire / en cours / terminé / refusé). Présentable au patient pour validation.

**Effort** : moyen

---

#### M7. Devis / Factures PDF

- Génération de devis avec codes CCAM, base de remboursement Sécu, part mutuelle, reste à charge
- Conversion devis → facture
- Suivi des paiements (table `payments`)
- Statistiques de CA cabinet

**Effort** : gros (intègre référentiel CCAM)

---

#### M8. Imagerie & photos

- Upload de radios (panoramique, rétro-alvéolaire), scanners CBCT, photos cliniques
- Tag par date / type / dent concernée
- Visionneuse avec zoom
- Comparaison avant/après côte à côte

**Effort** : moyen (côté backend), gros si on veut visionneuse DICOM (.dcm pour scans 3D)

---

#### M9. Suivi post-opératoire automatisé

- À la pose d'un implant, création automatique de RDV de contrôle J+7, J+30, J+90
- Notification au praticien à l'approche
- Le patient reçoit un email de rappel
- Champ « état de cicatrisation » à compléter (échelle, photos)

**Effort** : moyen (dépend de M2 agenda)

---

#### M10. Consentements signés numériquement

- Le patient signe au tactile sur tablette / souris dans son espace
- Stockage du consentement signé en PDF (avec hash et timestamp)
- Plusieurs templates : RGPD, acte chirurgical, anesthésie, photo avant/après

**Effort** : moyen

---

#### M11. Messagerie patient ↔ docteur

Canal sécurisé pour poser une question médicale entre deux RDV (différent du feedback générique vers l'équipe MIP).

- Le patient envoie depuis son portail
- Le docteur reçoit dans son inbox
- Notification email à chaque nouveau message

**Effort** : moyen (table `messages`, endpoints, 2 UIs simples)

---

#### M12. Notifications centralisées

Inbox dans l'application :
- Péremption proche (déjà calculée pour le patient, à étendre côté docteur)
- RDV à venir
- Message reçu
- Ticket répondu
- Action admin (suspension, etc.)

**Effort** : moyen

---

#### M13. 2FA pour les comptes sensibles

- Code à 6 chiffres envoyé par email à chaque login d'admin et docteur
- Optionnel pour patient
- Compatible TOTP (Google Authenticator) en bonus

**Effort** : faible (avec email) à moyen (avec TOTP)

---

### 🟡 Tier 3 — Différenciant

#### M14. Statistiques avancées

- Taux de succès des implants par marque / lot / docteur
- Cohort analysis (patients par tranche d'âge, par antécédent)
- Évolution du chiffre d'affaires
- Heat map des actes par jour de la semaine

**Effort** : moyen (Recharts existe déjà)

---

#### M15. Multi-cabinet

Un docteur exerce dans plusieurs cabinets / villes. Sélecteur de cabinet en haut du dashboard, statistiques filtrables.

**Effort** : moyen à gros

---

#### M16. Rôle réceptionniste / secrétaire

Accès limité :
- Voir agenda + le créer
- Voir identité patient (nom, contact)
- **Pas** d'accès aux notes cliniques, à l'anamnèse, aux ordonnances

**Effort** : moyen

---

#### M17. Export RGPD complet du dossier patient

Bouton « Télécharger tout mon dossier » :
- ZIP contenant : profil JSON, historique implants, documents PDF, consultations, ordonnances, factures, photos
- Disponible côté patient (auto-service) et côté docteur (sur demande)

**Pourquoi** : obligation légale RGPD (droit à la portabilité).

**Effort** : moyen

---

#### M18. Référentiel CCAM intégré

Base des codes d'actes médicaux français pour faciliter la facturation.
Recherche par mot-clé, autocomplétion dans les devis.

**Effort** : faible (BDD publique disponible)

---

#### M19. Synchronisation calendrier externe

- Export iCal de l'agenda
- Lien Google Calendar / Outlook bidirectionnel

**Effort** : moyen

---

#### M20. Téléconsultation

- Lien vidéo embarqué (Jitsi Meet en open source)
- Génération automatique du lien lors d'un RDV de type « téléconsultation »

**Effort** : faible (avec Jitsi)

---

## 3. Recommandation d'ordre d'implémentation

Si l'objectif est de passer du **POC traçabilité** au **logiciel médical réel**, voici l'ordre que je conseille — par bloc cohérent qui apporte une vraie valeur métier à chaque livraison.

| Ordre | Bloc | Items | Bénéfice |
|---|---|---|---|
| 1 | **Dossier médical** | M1 + M3 + M17 | Anamnèse, notes de consultation, export RGPD. **C'est ce qui transforme l'outil en logiciel médical.** |
| 2 | **Agenda** | M2 + M9 + M12 | Rendez-vous, suivi post-op auto, notifications centralisées. Brique centrale du cabinet. |
| 3 | **Actes médicaux** | M4 + M6 + M10 | Ordonnances, plan de traitement, consentements. Outils du quotidien. |
| 4 | **Finance** | M7 | Devis et factures. Indispensable pour un cabinet libéral. |
| 5 | **Sécurité & conformité** | M5 + M13 | Audit log + 2FA. Exigences réglementaires. |
| 6 | **Imagerie** | M8 | Radios et photos. Différenciant pour l'implantologie. |
| 7 | **Communication** | M11 | Messagerie patient ↔ docteur. |
| 8 | **Avancé** | M14 → M20 | Stats, multi-cabinet, secrétaire, etc. — selon priorités business. |

---

## 4. Hors périmètre / questions ouvertes

- **Rôle laboratoire** : structure proposée mais en attente de validation.
- **Téléconsultation** : faisable rapidement avec Jitsi mais pose des questions réglementaires (HDS).
- **Intégration Doctolib / Maiia** : grosse intégration, dépend des partenariats commerciaux.
- **Application mobile native** : possibilité de PWA dans l'immédiat, app native plus tard.
- **Connexion FSE / SESAM-Vitale** : très lourd, nécessite agrément ASIP-Santé.

---

## 5. Décisions à prendre

Pour avancer, il faut trancher sur :

1. **Périmètre cible** : reste-t-on focalisé implantologie, ou ouvre-t-on à la dentisterie générale ?
2. **Public cible** : praticien indépendant, cabinet de groupe, clinique ?
3. **Conformité** : visons-nous l'agrément HDS / certification logiciel dispositif médical ?
4. **Modèle économique** : SaaS abonnement, freemium, licence on-premise ?
5. **Priorité business** : commencer par les blocs 1+2 (dossier médical) ou plutôt par 4 (finance) qui génère plus immédiatement de la valeur perçue ?

Une fois ces décisions prises, on peut estimer plus finement et lancer l'implémentation.
