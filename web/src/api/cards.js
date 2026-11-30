import { fetchJson } from './http.js';

/** { updatedAt, expansions: [...], works: [{ workNo, neoStandard, count, pictures, expansions, file }] } */
export const getIndex = () => fetchJson('data/expansions.json');

/** Card[] of one OS, e.g. getWorkCards({ file: 'cards/OS11.json' }) */
export const getWorkCards = (work) => fetchJson(`data/${work.file}`);

/**
 * DeckLog title ids (= deck_param2), scraped from DeckLog's suggest API.
 * { updatedAt, titles: [{ id, name, workNo }], byWork: { OS03: 26, ... } }
 */
export const getDecklogTitles = () => fetchJson('data/decklog.json');
