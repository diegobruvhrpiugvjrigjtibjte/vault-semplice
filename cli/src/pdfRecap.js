'use strict';
// Genera un PDF di riepilogo dopo la creazione di un vault.
// NOTA DI SICUREZZA: il PDF NON contiene mai la password. Un riepilogo con la
// password dentro vanificherebbe la cifratura (chiunque apra il PDF potrebbe
// aprire anche il vault). Il PDF serve solo come "ricevuta" con i metadati.
const { writeFileSafe } = require('./safe');
const { t, localeDate } = require('./i18n');

function fmtDate(iso) {
  if (!iso) return t('pdf.noExpiry');
  try {
    return localeDate(iso, { dateStyle: 'long', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

/**
 * @param {object} vault - metadati del vault appena creato (da crypto.vaultMeta)
 * @param {object} meta - { vaultPath, securityLevelLabel, algorithm }
 * @param {string} outPath - dove salvare il PDF
 */
function generateRecapPdf(vault, meta, outPath) {
  return new Promise((resolve, reject) => {
    try {
      const PDFDocument = require('pdfkit');
      const doc = new PDFDocument({ size: 'A4', margin: 56 });
      const chunks = [];
      let size = 0;
      doc.on('error', reject);
      doc.on('data', (chunk) => {
        size += chunk.length;
        if (size > 16 * 1024 * 1024) { doc.destroy(new Error('PDF exceeds size limit')); return; }
        chunks.push(chunk);
      });
      doc.on('end', () => {
        try {
          writeFileSafe(outPath, Buffer.concat(chunks), { mode: 0o600, overwrite: meta.overwrite === true });
          resolve(outPath);
        } catch (err) { reject(err); }
      });

      doc.fontSize(22).fillColor('#0F6E56').text('Vault Semplice', { continued: false });
      doc.fontSize(12).fillColor('#5F5E5A').text(t('pdf.subtitle'));
      doc.moveDown(1.2);
      doc.strokeColor('#D3D1C7').lineWidth(1).moveTo(56, doc.y).lineTo(539, doc.y).stroke();
      doc.moveDown(1.2);

      const row = (label, value) => {
        doc.fontSize(10).fillColor('#888780').text(label);
        doc.fontSize(13).fillColor('#2C2C2A').text(String(value));
        doc.moveDown(0.7);
      };

      row(t('pdf.originalFileName'), vault.fileName);
      row(t('pdf.vaultFile'), meta.vaultPath);
      row(t('pdf.vaultId'), vault.id);
      row(t('pdf.originalSize'), t('pdf.bytes', { n: vault.size }));
      row(t('pdf.createdDate'), fmtDate(vault.createdAt));
      row(t('pdf.expiry'), fmtDate(vault.expiresAt));
      row(
        t('pdf.maxOpens'),
        vault.maxOpens && vault.maxOpens > 0 ? `${vault.maxOpens}` : t('pdf.maxOpensUnlimited')
      );
      row(t('pdf.securityLevel'), meta.securityLevelLabel || 'Standard');
      row(t('pdf.algorithm'), meta.algorithm || '');

      doc.moveDown(0.5);
      doc.strokeColor('#D3D1C7').lineWidth(1).moveTo(56, doc.y).lineTo(539, doc.y).stroke();
      doc.moveDown(1);

      doc.fontSize(10).fillColor('#A32D2D').text(t('pdf.passwordWarning'));

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

module.exports = { generateRecapPdf };
