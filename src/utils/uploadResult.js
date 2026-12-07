// Résultat de POST /storage/upload-bulk : 200 avec, par fichier, success et errorMessage.
// Un ré-upload du même nom remplace l'image côté API (URL versionnée ?v=...) : il n'y a plus de doublon refusé ni de
// confirmation d'écrasement. Seuls les vrais refus (taille, format) apparaissent ici.

export function failedUploadsMessage(res) {
  const failed = (Array.isArray(res?.files) ? res.files : []).filter((item) => item && !item.success);
  return failed
    .map((item) => `${item.originalFilename || "Fichier"} : ${item.errorMessage || "envoi impossible"}`)
    .join(" · ");
}

export function emptyUploadMessage(res) {
  return failedUploadsMessage(res) || "Aucune image n'a été uploadée.";
}

export function skippedUploadNotice(res) {
  const failed = failedUploadsMessage(res);
  return failed ? `Certains fichiers n'ont pas été envoyés : ${failed}` : "";
}
