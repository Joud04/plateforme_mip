// 📄 Génération du passeport implantaire (PDF) côté serveur.
//
//    Réutilise le même contenu que le PDF généré côté client par PatientPortal.jsx
//    (sections : identité patient, praticien référent, tableau des implants posés).
//    Renvoyé en buffer pour que l'appelant choisisse de le streamer ou de le persister.
//
//    Dépend de pdfkit (npm i pdfkit).

import PDFDocument from 'pdfkit';

const CIVILITY_LABEL = { 1: 'M.', 2: 'Mme', 3: 'Mlle' };

function formatDate(d) {
    if (!d) return '—';
    try { return new Date(d).toLocaleDateString('fr-FR'); }
    catch { return '—'; }
}

/**
 * Génère le PDF du passeport implantaire pour un patient.
 *
 * @param {object} pool - pool mysql2/promise
 * @param {number} patientId - id du patient (table patients)
 * @returns {Promise<Buffer>}
 */
export async function genererPasseport(pool, patientId) {
    // 1. Charge identité patient
    const [patientRows] = await pool.query(
        `SELECT id, first_name, last_name, civility, email, phone, date_birth
           FROM patients
          WHERE id = ?
          LIMIT 1`,
        [patientId]
    );
    if (patientRows.length === 0) {
        throw new Error("Patient introuvable");
    }
    const patient = patientRows[0];

    // 2. Charge praticien référent (1er docteur lié, le plus ancien)
    const [docRows] = await pool.query(
        `SELECT d.first_name, d.last_name, d.civility, d.email, d.medical_assoc_number
           FROM patient_allx_doctor pad
           JOIN doctors d ON d.id = pad.f_sysdoctor
          WHERE pad.f_syspatient = ?
          ORDER BY pad.datetime_insert ASC
          LIMIT 1`,
        [patientId]
    );
    const docteur = docRows[0] || null;

    // 3. Charge les implants posés
    const [implants] = await pool.query(
        `SELECT pi.date_treatment, pi.tooth_palmer_number, pi.batch_number, pi.expiry_date,
                pi.b_failureswitch, pi.comment,
                i.reference AS reference_implant, i.summary AS description
           FROM patient_allx_implant pi
           LEFT JOIN implants i ON i.id = pi.f_sysimplant
          WHERE pi.f_syspatient = ?
          ORDER BY pi.date_treatment DESC`,
        [patientId]
    );

    // 4. Compose le PDF
    return await new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: 'A4', margin: 40 });
        const chunks = [];
        doc.on('data', c => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        // En-tête
        doc.fontSize(20).font('Helvetica-Bold').text("Carte de Passeport Implantaire", 40, 40);
        doc.fontSize(10).font('Helvetica').fillColor('#666')
           .text("Document personnel — à conserver et présenter en cas de soins dentaires", 40, 66);
        doc.fillColor('#000');

        let y = 100;

        // Identité patient
        doc.fontSize(12).font('Helvetica-Bold').text("Identité du patient", 40, y); y += 18;
        doc.fontSize(10).font('Helvetica');
        const civ = CIVILITY_LABEL[patient.civility] || '';
        const nomComplet = `${civ} ${patient.first_name || ''} ${patient.last_name || ''}`.trim();
        doc.text(`Nom : ${nomComplet}`, 40, y); y += 14;
        doc.text(`Date de naissance : ${formatDate(patient.date_birth)}`, 40, y); y += 14;
        doc.text(`Email : ${patient.email || '—'}`, 40, y); y += 14;
        doc.text(`Téléphone : ${patient.phone || '—'}`, 40, y); y += 22;

        // Praticien référent
        if (docteur) {
            doc.font('Helvetica-Bold').text("Praticien référent", 40, y); y += 18;
            doc.font('Helvetica');
            const docCiv = CIVILITY_LABEL[docteur.civility] || '';
            doc.text(`${docCiv} ${docteur.first_name || ''} ${docteur.last_name || ''}`.trim(), 40, y); y += 14;
            if (docteur.medical_assoc_number) {
                doc.text(`N° RPPS : ${docteur.medical_assoc_number}`, 40, y); y += 14;
            }
            if (docteur.email) {
                doc.text(`Email : ${docteur.email}`, 40, y); y += 14;
            }
            y += 8;
        }

        // Tableau des implants
        doc.font('Helvetica-Bold').fontSize(12).text("Implants posés", 40, y); y += 18;

        if (implants.length === 0) {
            doc.font('Helvetica-Oblique').fontSize(10).fillColor('#888')
               .text("Aucun implant enregistré à ce jour.", 40, y);
            doc.fillColor('#000');
        } else {
            // En-tête du tableau
            const colX = [40, 110, 180, 260, 340, 430];
            const headers = ['Date pose', 'Dent', 'N° de lot', 'Péremption', 'Référence', 'Statut'];

            doc.fontSize(9).font('Helvetica-Bold');
            doc.rect(40, y, 515, 18).fillAndStroke('#285046', '#285046');
            doc.fillColor('white');
            headers.forEach((h, i) => doc.text(h, colX[i] + 4, y + 5, { width: (colX[i + 1] || 555) - colX[i] - 8 }));
            doc.fillColor('#000');
            y += 18;

            doc.font('Helvetica').fontSize(9);
            implants.forEach((im, idx) => {
                if (y > 760) { doc.addPage(); y = 40; }
                if (idx % 2 === 1) {
                    doc.rect(40, y, 515, 16).fillAndStroke('#f5f7f6', '#f5f7f6');
                    doc.fillColor('#000');
                }
                const cells = [
                    formatDate(im.date_treatment),
                    im.tooth_palmer_number ? String(im.tooth_palmer_number) : '—',
                    im.batch_number || '—',
                    formatDate(im.expiry_date),
                    im.reference_implant || '—',
                    im.b_failureswitch === 1 ? 'Échec' : 'Succès',
                ];
                cells.forEach((c, i) => doc.text(c, colX[i] + 4, y + 4, {
                    width: (colX[i + 1] || 555) - colX[i] - 8,
                    ellipsis: true,
                }));
                y += 16;
            });
        }

        // Pied de page
        const dateEdition = new Date().toLocaleDateString('fr-FR');
        doc.fontSize(8).fillColor('#888').font('Helvetica')
           .text(`Édité le ${dateEdition} · My Implant Passport · ID patient ${patient.id}`,
                 40, 800, { width: 515 });

        doc.end();
    });
}
