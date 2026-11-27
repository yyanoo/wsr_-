import { fetchJson } from './http.js';

/** { updatedAt, expansions: [...], works: [{ workNo, neoStandard, count, pictures, expansions, file }] } */
export const getIndex = () => fetchJson('data/expansions.json');

/** Card[] of one OS, e.g. getWorkCards({ file: 'cards/OS11.json' }) */
export const getWorkCards = (work) => fetchJson(`data/${work.file}`);
