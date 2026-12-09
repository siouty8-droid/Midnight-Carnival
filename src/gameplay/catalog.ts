/**
 * Complete catalog of the 12 item categories, 8 optional lore cassettes,
 * and 3 escape routes for Midnight Carnival.
 */

export type ItemCategory =
  | 'badge_cuivre'
  | 'badge_azur'
  | 'badge_carmin'
  | 'cle_guichet'
  | 'ticket_perfore'
  | 'fusible_a'
  | 'fusible_b'
  | 'manivelle'
  | 'courroie'
  | 'levier'
  | 'batterie'
  | 'bobine';

export type ExitRouteId = 'portal' | 'cyclone' | 'wheel';

export interface ItemSpec {
  readonly id: ItemCategory;
  readonly name: string;
  readonly shortName: string;
  readonly reusable: boolean;
  readonly installable: boolean;
  readonly description: string;
  readonly colorHex: string;
  readonly routeHint: ExitRouteId;
}

export const ITEM_CATALOG: Record<ItemCategory, ItemSpec> = {
  badge_cuivre: {
    id: 'badge_cuivre',
    name: 'Badge cuivre',
    shortName: 'Cuivre',
    reusable: true,
    installable: false,
    description: 'Ouvre le bureau des guichets sur le Parvis.',
    colorHex: '#cd7f42',
    routeHint: 'portal',
  },
  badge_azur: {
    id: 'badge_azur',
    name: 'Badge azur',
    shortName: 'Azur',
    reusable: true,
    installable: false,
    description: 'Ouvre la porte principale de l’atelier Cyclone.',
    colorHex: '#4b9cd3',
    routeHint: 'cyclone',
  },
  badge_carmin: {
    id: 'badge_carmin',
    name: 'Badge carmin',
    shortName: 'Carmin',
    reusable: true,
    installable: false,
    description: 'Autorise la nacelle depuis la cabine du superviseur.',
    colorHex: '#c43e3e',
    routeHint: 'wheel',
  },
  cle_guichet: {
    id: 'cle_guichet',
    name: 'Clé du guichet',
    shortName: 'Clé guichet',
    reusable: true,
    installable: false,
    description: 'Déverrouille le coffre des registres sur le Parvis.',
    colorHex: '#e3c36e',
    routeHint: 'portal',
  },
  ticket_perfore: {
    id: 'ticket_perfore',
    name: 'Ticket perforé',
    shortName: 'Ticket',
    reusable: true,
    installable: false,
    description: 'Ouvre l’accès à la cabine du superviseur de la Roue.',
    colorHex: '#e8d8b5',
    routeHint: 'wheel',
  },
  fusible_a: {
    id: 'fusible_a',
    name: 'Fusible A',
    shortName: 'Fusible A',
    reusable: false,
    installable: true,
    description: 'À installer dans le tableau du Dispatch (niveau −1) pour le Portail.',
    colorHex: '#d97a36',
    routeHint: 'portal',
  },
  fusible_b: {
    id: 'fusible_b',
    name: 'Fusible B',
    shortName: 'Fusible B',
    reusable: false,
    installable: true,
    description: 'Second fusible requis au Dispatch (niveau −1) pour le Portail.',
    colorHex: '#e69f45',
    routeHint: 'portal',
  },
  manivelle: {
    id: 'manivelle',
    name: 'Manivelle',
    shortName: 'Manivelle',
    reusable: false,
    installable: true,
    description: 'À installer dans le convoyeur de l’atelier Cyclone.',
    colorHex: '#a8b0b8',
    routeHint: 'cyclone',
  },
  courroie: {
    id: 'courroie',
    name: 'Courroie',
    shortName: 'Courroie',
    reusable: false,
    installable: true,
    description: 'Extraite du coffre à clavier ; complète la réparation du convoyeur.',
    colorHex: '#7d6c5d',
    routeHint: 'cyclone',
  },
  levier: {
    id: 'levier',
    name: 'Levier du Cyclone',
    shortName: 'Levier',
    reusable: false,
    installable: true,
    description: 'Trouvé en salle des opérateurs ; lance un cycle du Cyclone Express.',
    colorHex: '#c84b31',
    routeHint: 'cyclone',
  },
  batterie: {
    id: 'batterie',
    name: 'Batterie haute tension',
    shortName: 'Batterie',
    reusable: false,
    installable: true,
    description: 'Récupérée dans le coffre électrique du Dispatch ; alimente la Grande Roue.',
    colorHex: '#5ca370',
    routeHint: 'wheel',
  },
  bobine: {
    id: 'bobine',
    name: 'Bobine de traction',
    shortName: 'Bobine',
    reusable: false,
    installable: true,
    description: 'Récupérée dans le coffre électrique du Dispatch ; entraîne la Nacelle.',
    colorHex: '#c48f47',
    routeHint: 'wheel',
  },
};

export const ALL_ITEM_CATEGORIES: readonly ItemCategory[] = Object.keys(
  ITEM_CATALOG,
) as ItemCategory[];

export interface LoreCassetteSpec {
  readonly id: string;
  readonly index: number;
  readonly title: string;
  readonly speaker: string;
  readonly sectorHint: string;
  readonly transcript: string;
}

export const LORE_CASSETTES: readonly LoreCassetteSpec[] = [
  {
    id: 'cassette_1',
    index: 1,
    title: 'Bande 01 — Dernière entrée',
    speaker: 'Hélène, guichetière',
    sectorHint: 'Parvis',
    transcript:
      '« 23h40. L’horloge du Parvis vient de refuser minuit. Le Directeur a verrouillé les vantaux et coupé le code en deux entre mon bureau et les registres. Si quelqu’un écoute ceci, les fusibles sont au sous-sol. »',
  },
  {
    id: 'cassette_2',
    index: 2,
    title: 'Bande 02 — La valse mécanique',
    speaker: 'Marc, machiniste',
    sectorHint: 'Carrousel',
    transcript:
      '« Le carrousel tourne encore sur trois temps même sans courant principal. Le Directeur réagit au moindre carillon : lancez la musique si vous devez détourner son pas vers l’allée centrale. »',
  },
  {
    id: 'cassette_3',
    index: 3,
    title: 'Bande 03 — Derrière les miroirs',
    speaker: 'Claire, illusionniste',
    sectorHint: 'Palais des Miroirs',
    transcript:
      '« Nos coulisses donnent directement derrière l’atelier du Cyclone. Le mécanisme des miroirs grince fort, mais il ouvre un raccourci précieux — et j’ai laissé le code du coffre sur le billet des Illusions. »',
  },
  {
    id: 'cassette_4',
    index: 4,
    title: 'Bande 04 — Rideau noir',
    speaker: 'Sébastien, régisseur',
    sectorHint: 'Théâtre',
    transcript:
      '« Le passage des costumes ramène vers le Parvis sans traverser le Carrousel. Baissez-vous sous les estrades si les pas métalliques approchent : son bâti ne passe pas sous les abris bas. »',
  },
  {
    id: 'cassette_5',
    index: 5,
    title: 'Bande 05 — Quarante-cinq secondes',
    speaker: 'Nadia, mécanicienne',
    sectorHint: 'Atelier Cyclone',
    transcript:
      '« Le convoyeur a perdu sa manivelle et sa courroie. Même sans badge azur, on peut ramper par la trappe arrière. Une fois le levier tiré, la galerie du Cyclone ne reste dégagée que quarante-cinq secondes. »',
  },
  {
    id: 'cassette_6',
    index: 6,
    title: 'Bande 06 — Douze secondes au-dessus du vide',
    speaker: 'Arthur, superviseur',
    sectorHint: 'Grande Roue',
    transcript:
      '« La nacelle n’obéit plus qu’à une autorisation complète et deux pièces du Dispatch : batterie et bobine. L’ascension dure douze secondes exactement avant d’atteindre la trappe extérieure. »',
  },
  {
    id: 'cassette_7',
    index: 7,
    title: 'Bande 07 — Les bassins de Laguna',
    speaker: 'Lucie, technicienne',
    sectorHint: 'Laguna',
    transcript:
      '« Les pompes évacuent le corridor vers la Grande Roue. Leur vacarme attire le Directeur à travers la brume, mais l’eau coupée vous fait gagner de longues secondes. »',
  },
  {
    id: 'cassette_8',
    index: 8,
    title: 'Bande 08 — La cloche finale',
    speaker: 'Le Directeur (enregistrement)',
    sectorHint: 'Dispatch −1',
    transcript:
      '« Huit minutes après l’ouverture, la cloche sonne pour la dernière ronde. Aucun visiteur n’est censé franchir le seuil après minuit. Le parc ne ferme jamais — il recommence. »',
  },
] as const;

export const LORE_EPILOGUE = {
  title: 'Épilogue — L’aube derrière la grille',
  text: 'Les huit bandes réunies reconstituent la nuit où l’horloge du Parvis s’est figée. Construit pour ne jamais interrompre sa dernière représentation, l’automate du Directeur suit encore la partition de minuit : rondes, cloches et sorties scellées. Pourtant, chaque itinéraire maîtrisé prouve que la mécanique a ses failles — et qu’au-delà de la dixième minute, le jour finit toujours par revenir.',
};
