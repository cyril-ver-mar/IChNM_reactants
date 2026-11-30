let ready = null;

export function ensureChemistry() {
  if (!ready) {
    ready = (async () => {
      const { analyzeSmiles, initChemistry, matchAll } = await import('../chemistry.js');
      const { useChemistry } = await import('../domain.js');
      await initChemistry();
      useChemistry({ analyze: analyzeSmiles, matchAll });
    })().catch((error) => {
      ready = null;
      throw error;
    });
  }
  return ready;
}
