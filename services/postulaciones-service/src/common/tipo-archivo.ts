// El "mimetype" de un archivo subido lo declara el navegador (o quien haga la
// peticion), asi que se puede falsificar: un ejecutable renombrado como
// "hoja.pdf" llegaria como application/pdf. Por eso, ademas del mimetype, se
// revisan los primeros bytes del archivo ("firma" o "numero magico"), que
// dependen del formato real.

const FIRMAS: Record<string, number[]> = {
  // "%PDF"
  pdf: [0x25, 0x50, 0x44, 0x46],
  // Formato OLE2 de Word 97-2003 (.doc)
  doc: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1],
  // .docx es un ZIP: empieza por "PK\x03\x04"
  docx: [0x50, 0x4b, 0x03, 0x04],
};

export function coincideFirma(
  contenido: Buffer | undefined,
  extension: string,
): boolean {
  const firma = FIRMAS[extension];
  if (!firma || !contenido || contenido.length < firma.length) return false;
  return firma.every((byte, i) => contenido[i] === byte);
}
