// Liste des jeux. Pour ajouter un jeu : créer un fichier dans js/games/, l'importer ici. C'est tout.
import missiles from './missiles.js';
import epee from './epee.js';
import vaisseau from './vaisseau.js';
import radar from './radar.js';
import foret from './foret.js';
import tresor from './tresor.js';

import soleil from './soleil.js';
import patate from './patate.js';
import billes from './billes.js';
import cris from './cris.js';
import chirurgien from './chirurgien.js';
import pas from './pas.js';
import simon from './simon.js';
import dessin from './dessin.js';
import packA from './pack_a.js';
import packB from './pack_b.js';
import { registerPackC } from './pack_c.js';
import packD from './pack_d.js';
export const GAMES = [missiles, epee, vaisseau, radar, foret, tresor, soleil, patate, billes, cris, chirurgien, pas, simon, dessin, ...packA, ...packB, ...packD];
import { GAME_HOW } from '../core/models.js';
export const gameById = id => GAMES.find(g => g.id === id);
registerPackC(GAMES);
// Règles en français simple (core/models.js) : une seule source pour tous les écrans.
for (const g of GAMES) if (GAME_HOW[g.id]) g.how = GAME_HOW[g.id];
import tour from './tour.js';
GAMES.push(tour); if (GAME_HOW.tour) tour.how = GAME_HOW.tour;
import kamikaze from './kamikaze.js';
GAMES.push(kamikaze); if (GAME_HOW.kamikaze) kamikaze.how = GAME_HOW.kamikaze;
import billard from './billard.js';
GAMES.push(billard); if (GAME_HOW.billard) billard.how = GAME_HOW.billard;
import mecha from './mecha.js';
GAMES.push(mecha); if (GAME_HOW.mecha) mecha.how = GAME_HOW.mecha;
import zombies from './zombies.js';
GAMES.push(zombies); if (GAME_HOW.zombies) zombies.how = GAME_HOW.zombies;
