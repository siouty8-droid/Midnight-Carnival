/**
 * Central interactive gameplay state machine:
 * - 2-slot inventory & 12 item categories
 * - 3 escape routes (Portail du Parvis, Cyclone Express, Nacelle de la Roue)
 * - 4 optional noise-publishing attractions + shortcuts
 * - 3 safes (key/backup, keypad, powered)
 * - 8 optional lore cassettes + notebook clues
 * - Hold-to-interact actions within 2.25 m
 */

import { type Vec3, dist3 } from '../physics/math';
import { type PhysicsWorld } from '../physics/world';
import { type WorldBlueprint } from '../world/dimensions';
import { type ExitRouteId, type ItemCategory, ITEM_CATALOG, LORE_CASSETTES } from './catalog';
import {
  type InventoryState,
  type WorldItemEntity,
  consumeInstallableItem,
  createInventory,
  dropSelectedItem,
  hasItem,
  pickupWorldItem,
} from './inventory';
import { type GeneratedSeedData } from './seedGenerator';

export const INTERACTION_RANGE = 2.25;
export const CYCLONE_GALLERY_DURATION = 45.0;
export const WHEEL_GONDOLA_DURATION = 12.0;
export const CAROUSEL_PLAY_DURATION = 20.0;

export type KeypadTargetId = 'keypad_portal' | 'safe_records' | 'safe_workshop' | 'mech_wheel_auth';

export interface NoiseEvent {
  readonly id: number;
  readonly source: string;
  readonly pos: Vec3;
  readonly radius: number;
  readonly intensity: number;
  readonly time: number;
}

export interface NotebookEntry {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly code?: string;
}

export interface InteractableTarget {
  readonly id: string;
  readonly kind:
    | 'item'
    | 'cassette'
    | 'door'
    | 'safe'
    | 'note'
    | 'mechanism'
    | 'attraction';
  readonly label: string;
  readonly hint: string;
  readonly pos: Vec3;
  readonly holdDuration: number; // 0 = press E, >0 = hold E
  readonly canInteract: boolean;
}

export interface ActiveHoldState {
  targetId: string;
  label: string;
  elapsed: number;
  duration: number;
}

export interface GondolaTransitState {
  active: boolean;
  elapsed: number;
  duration: number;
  completed: boolean;
  startPos: Vec3;
  endPos: Vec3;
}

export interface GameplayCallbacks {
  onNoise?: (ev: NoiseEvent) => void;
  onSound?: (recipe: string, pos?: Vec3) => void;
  onSubtitle?: (text: string, durationSec?: number) => void;
  onOpenKeypad?: (target: KeypadTargetId, title: string, expectedLength: number, hint: string) => void;
  onOpenNote?: (title: string, body: string) => void;
  onCassetteCollected?: (cassetteId: string) => void;
  onExitTriggered?: (route: ExitRouteId) => void;
  onSplit?: (splitId: string, label: string) => void;
}

export class GameplayState {
  readonly blueprint: WorldBlueprint;
  readonly physics: PhysicsWorld;
  seedData: GeneratedSeedData;
  callbacks: GameplayCallbacks;

  inventory: InventoryState = createInventory();
  worldItems: WorldItemEntity[] = [];
  cassettes: Array<{ id: string; index: number; pos: Vec3; collected: boolean }> = [];
  notebook: NotebookEntry[] = [];
  private noiseCounter = 0;

  // Doors
  doorsOpen: Record<string, boolean> = {};

  // Portal route state
  fuseAInstalled = false;
  fuseBInstalled = false;
  recordsSafeOpen = false;
  officeNoteRead = false;
  recordsNoteRead = false;
  backupNoteRead = false;
  portalCodeEntered = false;

  // Cyclone route state
  illusionsNoteRead = false;
  workshopSafeOpen = false;
  crankInstalled = false;
  beltInstalled = false;
  leverInstalled = false;
  cycloneTimer = 0; // counts down from 45s while gallery open
  cycloneCycleCount = 0;
  cycloneBrakePulled = false;

  // Wheel route state
  wheelNoteRead = false;
  wheelAuthorized = false;
  dispatchPowerOn = false;
  electricSafeOpen = false;
  batteryInstalled = false;
  coilInstalled = false;
  wheelHatchOpen = false;
  gondola: GondolaTransitState = {
    active: false,
    elapsed: 0,
    duration: WHEEL_GONDOLA_DURATION,
    completed: false,
    startPos: { x: 0, y: 3.2, z: 38.5 },
    endPos: { x: 0, y: 3.2, z: 42.6 },
  };

  // Optional attractions
  carouselTimer = 0; // counts down from 20s
  mirrorsActivated = false;
  theaterActivated = false;
  pumpsActivated = false;

  // Test room
  testExitUnlocked = false;

  // Outcome
  escapedRoute: ExitRouteId | null = null;
  activeHold: ActiveHoldState | null = null;
  simTime = 0;

  constructor(
    blueprint: WorldBlueprint,
    physics: PhysicsWorld,
    seedData: GeneratedSeedData,
    callbacks: GameplayCallbacks = {},
  ) {
    this.blueprint = blueprint;
    this.physics = physics;
    this.seedData = seedData;
    this.callbacks = callbacks;
    this.reset(seedData);
  }

  /** Resets all puzzle/item/door state without recreating the physics or Babylon scene. */
  reset(newSeedData: GeneratedSeedData): void {
    this.seedData = newSeedData;
    this.inventory = createInventory();
    this.notebook = [];
    this.activeHold = null;
    this.escapedRoute = null;
    this.simTime = 0;

    this.fuseAInstalled = false;
    this.fuseBInstalled = false;
    this.recordsSafeOpen = false;
    this.officeNoteRead = false;
    this.recordsNoteRead = false;
    this.backupNoteRead = false;
    this.portalCodeEntered = false;

    this.illusionsNoteRead = false;
    this.workshopSafeOpen = false;
    this.crankInstalled = false;
    this.beltInstalled = false;
    this.leverInstalled = false;
    this.cycloneTimer = 0;
    this.cycloneCycleCount = 0;
    this.cycloneBrakePulled = false;

    this.wheelNoteRead = false;
    this.wheelAuthorized = false;
    this.dispatchPowerOn = false;
    this.electricSafeOpen = false;
    this.batteryInstalled = false;
    this.coilInstalled = false;
    this.wheelHatchOpen = false;
    this.gondola = {
      active: false,
      elapsed: 0,
      duration: WHEEL_GONDOLA_DURATION,
      completed: false,
      startPos: { x: 0, y: 3.2, z: 38.5 },
      endPos: { x: 0, y: 3.2, z: 42.6 },
    };

    this.carouselTimer = 0;
    this.mirrorsActivated = false;
    this.theaterActivated = false;
    this.pumpsActivated = false;
    this.testExitUnlocked = false;

    // Close all physical doors
    const allDoorIds = [
      'door_office',
      'door_portal',
      'door_workshop',
      'door_cyclone_gallery',
      'door_cyclone_exit',
      'door_supervisor',
      'door_wheel_exit',
      'door_coulisses',
      'door_costumes',
      'door_laguna',
      'door_test_exit',
    ];
    this.doorsOpen = {};
    for (const id of allDoorIds) {
      this.doorsOpen[id] = false;
      this.physics.setDoorOpen(id, false);
    }

    // Populate world items
    this.worldItems = newSeedData.items.map((it, idx) => ({
      uid: `item_${it.category}_${idx}`,
      category: it.category,
      pos: { ...it.pos },
      inWorld: it.container === 'world',
      revealed: it.container === 'world',
    }));

    // Populate lore cassettes
    this.cassettes = newSeedData.cassettes.map((c) => ({
      id: c.id,
      index: c.index,
      pos: { ...c.pos },
      collected: false,
    }));
  }

  setDoor(doorId: string, open: boolean): void {
    this.doorsOpen[doorId] = open;
    this.physics.setDoorOpen(doorId, open);
  }

  emitNoise(source: string, pos: Vec3, radius: number, intensity: number): void {
    const ev: NoiseEvent = {
      id: ++this.noiseCounter,
      source,
      pos: { ...pos },
      radius,
      intensity,
      time: this.simTime,
    };
    this.callbacks.onNoise?.(ev);
  }

  private addNotebookEntry(entry: NotebookEntry): void {
    if (!this.notebook.some((n) => n.id === entry.id)) {
      this.notebook.push(entry);
    }
  }

  /** Updates active timers (Carousel 20s, Cyclone 45s gallery, Gondola 12s transit) and exit triggers. */
  step(dt: number, playerPos: Vec3): { gondolaPlayerPos: Vec3 | null } {
    this.simTime += dt;

    if (this.carouselTimer > 0) {
      this.carouselTimer = Math.max(0, this.carouselTimer - dt);
    }

    if (this.cycloneTimer > 0 && !this.cycloneBrakePulled) {
      this.cycloneTimer = Math.max(0, this.cycloneTimer - dt);
      if (this.cycloneTimer === 0) {
        this.setDoor('door_cyclone_gallery', false);
        this.callbacks.onSubtitle?.('La galerie du Cyclone se referme. Relancez un cycle depuis la salle des opérateurs.', 4);
        this.callbacks.onSound?.('gate_close', { x: -27, y: 3.2, z: 42.5 });
      }
    }

    let gondolaPlayerPos: Vec3 | null = null;
    if (this.gondola.active) {
      this.gondola.elapsed += dt;
      const t = Math.min(1, this.gondola.elapsed / this.gondola.duration);
      // Smooth arc over the Ferris Wheel barrier up to +9m peak and down onto exterior platform!
      const arcY = Math.sin(t * Math.PI) * 7.5;
      gondolaPlayerPos = {
        x: this.gondola.startPos.x + (this.gondola.endPos.x - this.gondola.startPos.x) * t,
        y: this.gondola.startPos.y + arcY,
        z: this.gondola.startPos.z + (this.gondola.endPos.z - this.gondola.startPos.z) * t,
      };
      if (t >= 1) {
        this.gondola.active = false;
        this.gondola.completed = true;
        gondolaPlayerPos = { ...this.gondola.endPos };
        this.callbacks.onSound?.('gondola_arrive', gondolaPlayerPos);
        this.callbacks.onSubtitle?.('Palier extérieur atteint ! Ouvrez la trappe pour descendre la passerelle.', 4);
        this.callbacks.onSplit?.('wheel_transit', 'Transit Nacelle terminé');
      }
    }

    // Physical exit trigger volumes (only when not already escaped)
    if (!this.escapedRoute) {
      if (this.blueprint.mapId === 'parvis-test-2') {
        if (this.doorsOpen['door_test_exit'] && playerPos.z >= 12.2) {
          this.escapedRoute = 'portal';
          this.callbacks.onExitTriggered?.('portal');
        }
      } else {
        // Portal exit: pass through main double leaves Z <= -43.0
        if (this.doorsOpen['door_portal'] && playerPos.z <= -43.0 && Math.abs(playerPos.x) <= 4.5) {
          this.escapedRoute = 'portal';
          this.callbacks.onExitTriggered?.('portal');
        }
        // Cyclone exit: past emergency brake gate X <= -43.0 on upper deck
        if (
          this.doorsOpen['door_cyclone_exit'] &&
          playerPos.x <= -43.0 &&
          playerPos.z >= 39.5 &&
          playerPos.y >= 2.5
        ) {
          this.escapedRoute = 'cyclone';
          this.callbacks.onExitTriggered?.('cyclone');
        }
        // Wheel exit: past exterior platform hatch Z >= 45.0 on upper deck
        if (
          this.doorsOpen['door_wheel_exit'] &&
          playerPos.z >= 45.0 &&
          Math.abs(playerPos.x) <= 6.0 &&
          playerPos.y >= 2.5
        ) {
          this.escapedRoute = 'wheel';
          this.callbacks.onExitTriggered?.('wheel');
        }
      }
    }

    return { gondolaPlayerPos };
  }

  /** Lists all currently relevant interactable objects in the world with positions & labels. */
  getAllInteractables(): InteractableTarget[] {
    const list: InteractableTarget[] = [];

    // 1. World Items
    for (const item of this.worldItems) {
      if (!item.inWorld || !item.revealed) continue;
      const spec = ITEM_CATALOG[item.category];
      list.push({
        id: item.uid,
        kind: 'item',
        label: `Ramasser ${spec.name}`,
        hint: spec.description,
        pos: { x: item.pos.x, y: item.pos.y + 0.55, z: item.pos.z },
        holdDuration: 0,
        canInteract: true,
      });
    }

    // 2. Lore Cassettes
    for (const cas of this.cassettes) {
      if (cas.collected) continue;
      const spec = LORE_CASSETTES.find((l) => l.id === cas.id);
      list.push({
        id: cas.id,
        kind: 'cassette',
        label: `Écouter ${spec?.title ?? cas.id}`,
        hint: 'Cassette audio facultative (le chrono continue)',
        pos: { x: cas.pos.x, y: cas.pos.y + 0.5, z: cas.pos.z },
        holdDuration: 0,
        canInteract: true,
      });
    }

    if (this.blueprint.mapId === 'parvis-test-2') {
      if (!this.doorsOpen['door_test_exit']) {
        const hasBadge = hasItem(this.inventory, 'badge_cuivre');
        list.push({
          id: 'door_test_exit',
          kind: 'door',
          label: hasBadge ? 'Ouvrir la porte de validation' : 'Porte de validation (Badge cuivre requis)',
          hint: hasBadge ? 'Utiliser Badge cuivre' : 'Ramassez le Badge cuivre dans la salle',
          pos: { x: 0, y: 1.2, z: 11.4 },
          holdDuration: 0,
          canInteract: hasBadge,
        });
      }
      return list;
    }

    // 3. Doors (locked by reusable badges/ticket)
    if (!this.doorsOpen['door_office']) {
      const ok = hasItem(this.inventory, 'badge_cuivre');
      list.push({
        id: 'door_office',
        kind: 'door',
        label: ok ? 'Ouvrir Bureau des guichets' : 'Bureau des guichets (Badge cuivre requis)',
        hint: 'Badge cuivre réutilisable',
        pos: { x: -6.8, y: 1.2, z: -29 },
        holdDuration: 0,
        canInteract: ok,
      });
    }

    if (!this.doorsOpen['door_workshop']) {
      const ok = hasItem(this.inventory, 'badge_azur');
      list.push({
        id: 'door_workshop',
        kind: 'door',
        label: ok ? 'Ouvrir Atelier Cyclone' : 'Atelier Cyclone (Badge azur ou détour arrière accroupi)',
        hint: 'Badge azur réutilisable',
        pos: { x: -27.8, y: 1.2, z: 24.5 },
        holdDuration: 0,
        canInteract: ok,
      });
    }

    if (!this.doorsOpen['door_supervisor']) {
      const ok = hasItem(this.inventory, 'ticket_perfore');
      list.push({
        id: 'door_supervisor',
        kind: 'door',
        label: ok ? 'Ouvrir Cabine du superviseur' : 'Cabine du superviseur (Ticket perforé requis)',
        hint: 'Ticket perforé réutilisable',
        pos: { x: -5.8, y: 1.2, z: 22.5 },
        holdDuration: 0,
        canInteract: ok,
      });
    }

    // 4. Notes & Clues
    list.push({
      id: 'note_office',
      kind: 'note',
      label: 'Lire le registre du bureau (1re moitié code Portail)',
      hint: this.officeNoteRead ? `Code noté : ${this.seedData.codes.officeHalf}` : 'Ajoute l’indice au carnet',
      pos: { x: -11.5, y: 1.0, z: -29 },
      holdDuration: 0,
      canInteract: true,
    });

    list.push({
      id: 'note_backup',
      kind: 'note',
      label: 'Lire la note de secours du Dispatch',
      hint: this.backupNoteRead
        ? `Code secours registres : ${this.seedData.codes.recordsBackup}`
        : 'Code de secours pour le coffre des registres',
      pos: { x: 28.4, y: -3.0, z: 4.0 },
      holdDuration: 0,
      canInteract: true,
    });

    list.push({
      id: 'note_illusions',
      kind: 'note',
      label: 'Lire le billet des Illusions',
      hint: this.illusionsNoteRead
        ? `Code coffre atelier : ${this.seedData.codes.illusionsWorkshop}`
        : 'Code du coffre à clavier de l’atelier',
      pos: { x: -37.5, y: 1.0, z: 8.5 },
      holdDuration: 0,
      canInteract: true,
    });

    list.push({
      id: 'note_wheel_code',
      kind: 'note',
      label: 'Lire la fiche du panneau de la Roue',
      hint: this.wheelNoteRead
        ? `Code panneau Roue : ${this.seedData.codes.wheelPanel}`
        : 'Alternative au Badge carmin pour la cabine superviseur',
      pos: { x: 40, y: 1.0, z: 37 },
      holdDuration: 0,
      canInteract: true,
    });

    // 5. Safes
    list.push({
      id: 'safe_records',
      kind: 'safe',
      label: this.recordsSafeOpen
        ? 'Consulter le coffre des registres (2e moitié code Portail)'
        : hasItem(this.inventory, 'cle_guichet')
          ? 'Déverrouiller Coffre des registres (Clé du guichet)'
          : 'Coffre des registres (Clé du guichet ou code de secours)',
      hint: this.recordsSafeOpen
        ? `2e moitié : ${this.seedData.codes.recordsHalf}`
        : 'Ouvre avec la clé ou le clavier de secours',
      pos: { x: 11.2, y: 1.0, z: -29 },
      holdDuration: !this.recordsSafeOpen && hasItem(this.inventory, 'cle_guichet') ? 0.6 : 0,
      canInteract: true,
    });

    if (!this.workshopSafeOpen) {
      list.push({
        id: 'safe_workshop',
        kind: 'safe',
        label: 'Coffre à clavier de l’atelier (Courroie)',
        hint: this.illusionsNoteRead
          ? `Code connu : ${this.seedData.codes.illusionsWorkshop}`
          : 'Lire le billet des Illusions dans le Palais des Miroirs',
        pos: { x: -41, y: 1.0, z: 28 },
        holdDuration: 0,
        canInteract: true,
      });
    }

    if (!this.electricSafeOpen) {
      list.push({
        id: 'safe_electric',
        kind: 'safe',
        label: this.dispatchPowerOn
          ? 'Ouvrir Coffre électrique (Batterie & Bobine)'
          : 'Coffre électrique hors tension (Activer disjoncteur Dispatch)',
        hint: 'Contient la Batterie et la Bobine de la Grande Roue',
        pos: { x: 41.2, y: -3.0, z: 5 },
        holdDuration: this.dispatchPowerOn ? 0.8 : 0,
        canInteract: this.dispatchPowerOn,
      });
    }

    // 6. Route Mechanisms
    // Dispatch Fuses (installable one by one!)
    if (!this.fuseAInstalled || !this.fuseBInstalled) {
      const canA = !this.fuseAInstalled && hasItem(this.inventory, 'fusible_a');
      const canB = !this.fuseBInstalled && hasItem(this.inventory, 'fusible_b');
      const count = (this.fuseAInstalled ? 1 : 0) + (this.fuseBInstalled ? 1 : 0);
      list.push({
        id: 'mech_dispatch_fuses',
        kind: 'mechanism',
        label: canA
          ? 'Installer Fusible A (Maintenir E)'
          : canB
            ? 'Installer Fusible B (Maintenir E)'
            : `Tableau des Fusibles (${count}/2 installés)`,
        hint: 'Installer Fusible A et Fusible B un par un pour alimenter le Portail',
        pos: { x: 28, y: -2.8, z: -11 },
        holdDuration: canA || canB ? 1.1 : 0,
        canInteract: canA || canB,
      });
    }

    // Dispatch Power Breaker
    if (!this.dispatchPowerOn) {
      list.push({
        id: 'mech_dispatch_power',
        kind: 'mechanism',
        label: 'Enclencher le disjoncteur du Dispatch (Maintenir E)',
        hint: 'Alimente le coffre électrique (Batterie et Bobine)',
        pos: { x: 41.2, y: -2.8, z: -2 },
        holdDuration: 0.9,
        canInteract: true,
      });
    }

    // Portal Clock Keypad
    if (!this.doorsOpen['door_portal']) {
      const powered = this.fuseAInstalled && this.fuseBInstalled;
      list.push({
        id: 'keypad_portal',
        kind: 'mechanism',
        label: powered
          ? 'Clavier sous l’horloge du Portail'
          : 'Clavier du Portail (Fusibles A & B requis au Dispatch −1)',
        hint: 'Saisir le code bureau + code registres (6 chiffres)',
        pos: { x: -2.2, y: 1.3, z: -39.5 },
        holdDuration: 0,
        canInteract: powered,
      });
    }

    // Cyclone Conveyor (install Crank & Belt one by one!)
    if (!this.crankInstalled || !this.beltInstalled) {
      const canCrank = !this.crankInstalled && hasItem(this.inventory, 'manivelle');
      const canBelt = !this.beltInstalled && hasItem(this.inventory, 'courroie');
      const count = (this.crankInstalled ? 1 : 0) + (this.beltInstalled ? 1 : 0);
      list.push({
        id: 'mech_conveyor',
        kind: 'mechanism',
        label: canCrank
          ? 'Installer Manivelle dans le convoyeur (Maintenir E)'
          : canBelt
            ? 'Installer Courroie dans le convoyeur (Maintenir E)'
            : `Convoyeur Cyclone (${count}/2 pièces : Manivelle + Courroie)`,
        hint: 'Pièces installables une par une',
        pos: { x: -34, y: 1.0, z: 29.8 },
        holdDuration: canCrank || canBelt ? 1.1 : 0,
        canInteract: canCrank || canBelt,
      });
    }

    // Cyclone Operator Console
    const conveyorReady = this.crankInstalled && this.beltInstalled;
    const canInstallLever = !this.leverInstalled && hasItem(this.inventory, 'levier');
    const canLaunchCycle = conveyorReady && (this.leverInstalled || canInstallLever) && this.cycloneTimer <= 0;
    list.push({
      id: 'mech_cyclone_console',
      kind: 'mechanism',
      label: !conveyorReady
        ? 'Console Cyclone (Réparer le convoyeur d’abord)'
        : !this.leverInstalled
          ? canInstallLever
            ? 'Installer le Levier et lancer un cycle (Maintenir E)'
            : 'Console Cyclone (Levier requis — salle des opérateurs)'
          : this.cycloneTimer > 0
            ? `Cycle Cyclone actif (${Math.ceil(this.cycloneTimer)} s restantes)`
            : 'Relancer un cycle Cyclone Express (45 s)',
      hint: 'Ouvre la galerie supérieure pendant 45 secondes',
      pos: { x: -18.4, y: 1.2, z: 34.2 },
      holdDuration: canLaunchCycle ? 0.9 : 0,
      canInteract: canLaunchCycle,
    });

    // Cyclone Emergency Brake
    if (!this.cycloneBrakePulled) {
      list.push({
        id: 'mech_cyclone_brake',
        kind: 'mechanism',
        label: 'Abaisser le frein de secours du Cyclone (Maintenir E)',
        hint: 'Ouvre la descente vers la route',
        pos: { x: -39.5, y: 4.3, z: 43.4 },
        holdDuration: 0.85,
        canInteract: true,
      });
    }

    // Wheel Supervisor Authorization Panel
    if (!this.wheelAuthorized) {
      const hasCarmin = hasItem(this.inventory, 'badge_carmin');
      list.push({
        id: 'mech_wheel_auth',
        kind: 'mechanism',
        label: hasCarmin
          ? 'Autoriser la Nacelle (Badge carmin)'
          : 'Panneau d’autorisation (Badge carmin ou code panneau)',
        hint: this.wheelNoteRead
          ? `Code panneau connu : ${this.seedData.codes.wheelPanel}`
          : 'Utiliser Badge carmin ou le code trouvé à Laguna',
        pos: { x: -10.5, y: 1.2, z: 22.5 },
        holdDuration: hasCarmin ? 0.6 : 0,
        canInteract: true,
      });
    }

    // Wheel Drive Motor (Battery & Coil one by one)
    if (!this.batteryInstalled || !this.coilInstalled) {
      const canBat = !this.batteryInstalled && hasItem(this.inventory, 'batterie');
      const canCoil = !this.coilInstalled && hasItem(this.inventory, 'bobine');
      const count = (this.batteryInstalled ? 1 : 0) + (this.coilInstalled ? 1 : 0);
      list.push({
        id: 'mech_wheel_drive',
        kind: 'mechanism',
        label: canBat
          ? 'Installer Batterie dans la Grande Roue (Maintenir E)'
          : canCoil
            ? 'Installer Bobine dans la Grande Roue (Maintenir E)'
            : `Moteur de la Grande Roue (${count}/2 : Batterie + Bobine)`,
        hint: 'Récupérer Batterie et Bobine dans le coffre électrique du Dispatch',
        pos: { x: 9.5, y: 1.1, z: 25.8 },
        holdDuration: canBat || canCoil ? 1.1 : 0,
        canInteract: canBat || canCoil,
      });
    }

    // Wheel Gondola Boarding
    if (!this.gondola.active && !this.gondola.completed) {
      const ready = this.wheelAuthorized && this.batteryInstalled && this.coilInstalled;
      list.push({
        id: 'mech_wheel_gondola',
        kind: 'mechanism',
        label: ready
          ? 'Embarquer dans la Nacelle (Transit 12 s)'
          : 'Nacelle de la Roue (Autorisation + Batterie + Bobine requises)',
        hint: 'Relie le belvédère au palier extérieur en 12 secondes',
        pos: { x: 0, y: 4.3, z: 38.5 },
        holdDuration: ready ? 0.6 : 0,
        canInteract: ready,
      });
    }

    // Wheel Exterior Platform Hatch
    if (!this.wheelHatchOpen) {
      list.push({
        id: 'mech_wheel_hatch',
        kind: 'mechanism',
        label: 'Ouvrir la trappe du palier extérieur (Maintenir E)',
        hint: 'Libère la passerelle de sortie',
        pos: { x: 0, y: 4.2, z: 43.6 },
        holdDuration: 0.9,
        canInteract: true,
      });
    }

    // 7. Optional Attractions (publish noise events attracting Director!)
    list.push({
      id: 'attr_carousel',
      kind: 'attraction',
      label:
        this.carouselTimer > 0
          ? `Carrousel en marche (${Math.ceil(this.carouselTimer)} s)`
          : 'Lancer le Carrousel (20 s — attire le Directeur)',
      hint: 'Publie un événement sonore important sur l’allée centrale',
      pos: { x: 0, y: 1.1, z: -5.4 },
      holdDuration: 0,
      canInteract: this.carouselTimer <= 0,
    });

    if (!this.mirrorsActivated) {
      list.push({
        id: 'attr_mirrors',
        kind: 'attraction',
        label: 'Actionner les Miroirs (ouvre les coulisses vers l’Atelier)',
        hint: 'Raccourci bruyant — attire le Directeur',
        pos: { x: -28.2, y: 1.2, z: 11.2 },
        holdDuration: 0.7,
        canInteract: true,
      });
    }

    if (!this.theaterActivated) {
      list.push({
        id: 'attr_theater',
        kind: 'attraction',
        label: 'Lever le rideau du Théâtre (ouvre le passage des costumes)',
        hint: 'Raccourci vers le Parvis — attire le Directeur',
        pos: { x: -28, y: 1.2, z: -10.1 },
        holdDuration: 0.7,
        canInteract: true,
      });
    }

    if (!this.pumpsActivated) {
      list.push({
        id: 'attr_pumps',
        kind: 'attraction',
        label: 'Activer les Pompes de Laguna (ouvre le corridor)',
        hint: 'Raccourci vers la Grande Roue — attire le Directeur',
        pos: { x: 22, y: 1.2, z: 19.8 },
        holdDuration: 0.8,
        canInteract: true,
      });
    }

    return list;
  }

  /** Finds the best aimed interactable within 2.25 m of player eye position (blocked by walls/closed doors). */
  findTargetedInteractable(eyePos: Vec3, lookDir: Vec3): InteractableTarget | null {
    if (this.gondola.active) return null;

    const candidates = this.getAllInteractables();
    let best: InteractableTarget | null = null;
    let bestScore = Infinity;

    for (const target of candidates) {
      const d = dist3(eyePos, target.pos);
      if (d > INTERACTION_RANGE) continue;

      const dx = (target.pos.x - eyePos.x) / Math.max(0.001, d);
      const dy = (target.pos.y - eyePos.y) / Math.max(0.001, d);
      const dz = (target.pos.z - eyePos.z) / Math.max(0.001, d);
      const dot = dx * lookDir.x + dy * lookDir.y + dz * lookDir.z;
      const minDot = d < 1.1 ? 0.35 : 0.62;
      if (dot < minDot) continue;

      // Never allow grabbing or activating through solid walls or closed doors
      const doorId = target.kind === 'door' ? target.id : undefined;
      if (!this.physics.hasInteractionLineOfSight(eyePos, target.pos, doorId)) continue;

      const score = d - dot * 1.1;
      if (score < bestScore) {
        bestScore = score;
        best = target;
      }
    }
    return best;
  }

  /** Executes an interaction (instant or completed hold). */
  executeInteract(targetId: string, playerFeetPos: Vec3): boolean {
    if (this.gondola.active) return false;
    const groundedDropPos: Vec3 = {
      x: playerFeetPos.x,
      y: this.physics.sampleFloorHeight(playerFeetPos.x, playerFeetPos.z, playerFeetPos.y).y,
      z: playerFeetPos.z,
    };

    // 1. World item pickup / swap
    const itemEnt = this.worldItems.find((w) => w.uid === targetId && w.inWorld && w.revealed);
    if (itemEnt) {
      const res = pickupWorldItem(this.inventory, itemEnt, this.worldItems, groundedDropPos);
      const spec = ITEM_CATALOG[res.picked];
      this.callbacks.onSound?.(res.swappedOut ? 'swap_item' : 'pickup', itemEnt.pos);
      this.callbacks.onSubtitle?.(
        res.swappedOut
          ? `${spec.name} récupéré (échangé contre ${ITEM_CATALOG[res.swappedOut].name}).`
          : `${spec.name} récupéré.`,
        2.6,
      );
      return true;
    }

    // 2. Lore cassette
    const cas = this.cassettes.find((c) => c.id === targetId && !c.collected);
    if (cas) {
      cas.collected = true;
      const spec = LORE_CASSETTES.find((l) => l.id === cas.id);
      this.callbacks.onSound?.('cassette', cas.pos);
      this.callbacks.onCassetteCollected?.(cas.id);
      if (spec) {
        this.addNotebookEntry({
          id: spec.id,
          title: spec.title,
          body: `${spec.speaker} — ${spec.transcript}`,
        });
        this.callbacks.onSubtitle?.(`${spec.title} : ${spec.transcript}`, 7);
      }
      return true;
    }

    // 3. Doors & Mechanisms
    switch (targetId) {
      case 'door_test_exit':
        if (hasItem(this.inventory, 'badge_cuivre')) {
          this.setDoor('door_test_exit', true);
          this.testExitUnlocked = true;
          this.callbacks.onSound?.('door_unlock', { x: 0, y: 1.2, z: 12 });
          this.callbacks.onSubtitle?.('Porte de validation déverrouillée.', 2.5);
          return true;
        }
        return false;

      case 'door_office':
        if (hasItem(this.inventory, 'badge_cuivre')) {
          this.setDoor('door_office', true);
          this.callbacks.onSound?.('door_unlock', { x: -7, y: 1.2, z: -29 });
          this.callbacks.onSubtitle?.('Bureau des guichets ouvert (Badge cuivre).', 2.6);
          return true;
        }
        return false;

      case 'door_workshop':
        if (hasItem(this.inventory, 'badge_azur')) {
          this.setDoor('door_workshop', true);
          this.callbacks.onSound?.('door_unlock', { x: -28, y: 1.2, z: 24.5 });
          this.callbacks.onSubtitle?.('Atelier Cyclone ouvert (Badge azur).', 2.6);
          return true;
        }
        return false;

      case 'door_supervisor':
        if (hasItem(this.inventory, 'ticket_perfore')) {
          this.setDoor('door_supervisor', true);
          this.callbacks.onSound?.('door_unlock', { x: -6, y: 1.2, z: 22.5 });
          this.callbacks.onSubtitle?.('Cabine du superviseur ouverte (Ticket perforé).', 2.6);
          return true;
        }
        return false;

      case 'note_office': {
        this.officeNoteRead = true;
        const body = `Registre du guichet : « Première moitié du code du Portail du Parvis : ${this.seedData.codes.officeHalf}. Combiner avec la seconde moitié conservée dans le coffre des registres. »`;
        this.addNotebookEntry({
          id: 'code_office',
          title: 'Portail — 1re moitié (Bureau)',
          body,
          code: this.seedData.codes.officeHalf,
        });
        this.callbacks.onSound?.('paper');
        this.callbacks.onOpenNote?.('Registre du bureau des guichets', body);
        return true;
      }

      case 'note_backup': {
        this.backupNoteRead = true;
        const body = `Note de maintenance Dispatch : « En cas de perte de la clé du guichet, le clavier de secours du coffre des registres accepte le code ${this.seedData.codes.recordsBackup}. »`;
        this.addNotebookEntry({
          id: 'code_backup',
          title: 'Code de secours — Coffre des registres',
          body,
          code: this.seedData.codes.recordsBackup,
        });
        this.callbacks.onSound?.('paper');
        this.callbacks.onOpenNote?.('Note de secours du Dispatch', body);
        return true;
      }

      case 'note_illusions': {
        this.illusionsNoteRead = true;
        const body = `Billet des Illusions : « La courroie de rechange du Cyclone est verrouillée dans le coffre à clavier de l’atelier. Combinaison : ${this.seedData.codes.illusionsWorkshop}. »`;
        this.addNotebookEntry({
          id: 'code_illusions',
          title: 'Cyclone — Code coffre atelier',
          body,
          code: this.seedData.codes.illusionsWorkshop,
        });
        this.callbacks.onSound?.('paper');
        this.callbacks.onOpenNote?.('Billet des Illusions', body);
        return true;
      }

      case 'note_wheel_code': {
        this.wheelNoteRead = true;
        const body = `Fiche technique Laguna : « Code d’autorisation de secours pour le panneau de la cabine superviseur (Grande Roue) : ${this.seedData.codes.wheelPanel}. »`;
        this.addNotebookEntry({
          id: 'code_wheel',
          title: 'Grande Roue — Code panneau superviseur',
          body,
          code: this.seedData.codes.wheelPanel,
        });
        this.callbacks.onSound?.('paper');
        this.callbacks.onOpenNote?.('Fiche du panneau de la Roue', body);
        return true;
      }

      case 'safe_records': {
        if (this.recordsSafeOpen) {
          this.recordsNoteRead = true;
          const body = `Coffre des registres : « Seconde moitié du code du Portail : ${this.seedData.codes.recordsHalf}. »`;
          this.callbacks.onSound?.('paper');
          this.callbacks.onOpenNote?.('Coffre des registres', body);
          return true;
        }
        if (hasItem(this.inventory, 'cle_guichet')) {
          this.unlockRecordsSafe();
          return true;
        }
        this.callbacks.onOpenKeypad?.(
          'safe_records',
          'Coffre des registres (Code de secours)',
          4,
          this.backupNoteRead
            ? `Code noté : ${this.seedData.codes.recordsBackup}`
            : 'Code 4 chiffres (note de secours au Dispatch −1)',
        );
        return true;
      }

      case 'safe_workshop': {
        this.callbacks.onOpenKeypad?.(
          'safe_workshop',
          'Coffre à clavier de l’atelier',
          4,
          this.illusionsNoteRead
            ? `Code noté : ${this.seedData.codes.illusionsWorkshop}`
            : 'Code 4 chiffres (billet des Illusions, Palais des Miroirs)',
        );
        return true;
      }

      case 'safe_electric': {
        if (!this.dispatchPowerOn) return false;
        this.electricSafeOpen = true;
        for (const it of this.worldItems) {
          if (it.category === 'batterie' || it.category === 'bobine') {
            it.inWorld = true;
            it.revealed = true;
          }
        }
        this.callbacks.onSound?.('safe_open', { x: 41, y: -3, z: 5 });
        this.callbacks.onSubtitle?.('Coffre électrique ouvert : Batterie et Bobine accessibles.', 3.2);
        this.callbacks.onSplit?.('dispatch_safe', 'Coffre électrique ouvert');
        return true;
      }

      case 'mech_dispatch_fuses': {
        if (!this.fuseAInstalled && consumeInstallableItem(this.inventory, 'fusible_a')) {
          this.fuseAInstalled = true;
          this.callbacks.onSound?.('install_electric', { x: 28, y: -3, z: -11 });
          this.callbacks.onSubtitle?.('Fusible A installé au Dispatch.', 2.6);
          this.emitNoise('dispatch_fuse', { x: 28, y: -3, z: -11 }, 16, 0.5);
          if (this.fuseBInstalled) this.callbacks.onSplit?.('portal_fuses', 'Fusibles A & B installés');
          return true;
        }
        if (!this.fuseBInstalled && consumeInstallableItem(this.inventory, 'fusible_b')) {
          this.fuseBInstalled = true;
          this.callbacks.onSound?.('install_electric', { x: 28, y: -3, z: -11 });
          this.callbacks.onSubtitle?.('Fusible B installé au Dispatch.', 2.6);
          this.emitNoise('dispatch_fuse', { x: 28, y: -3, z: -11 }, 16, 0.5);
          if (this.fuseAInstalled) this.callbacks.onSplit?.('portal_fuses', 'Fusibles A & B installés');
          return true;
        }
        return false;
      }

      case 'mech_dispatch_power': {
        this.dispatchPowerOn = true;
        this.callbacks.onSound?.('power_on', { x: 41, y: -3, z: -2 });
        this.emitNoise('dispatch_power', { x: 41, y: -3, z: -2 }, 22, 0.65);
        this.callbacks.onSubtitle?.('Courant du Dispatch rétabli : coffre électrique déverrouillable.', 3);
        return true;
      }

      case 'keypad_portal': {
        if (!this.fuseAInstalled || !this.fuseBInstalled) return false;
        const hintParts: string[] = [];
        if (this.officeNoteRead) hintParts.push(`Bureau: ${this.seedData.codes.officeHalf}`);
        if (this.recordsNoteRead) hintParts.push(`Registres: ${this.seedData.codes.recordsHalf}`);
        this.callbacks.onOpenKeypad?.(
          'keypad_portal',
          'Clavier du Portail du Parvis (6 chiffres)',
          6,
          hintParts.length > 0 ? hintParts.join(' · ') : 'Code bureau (3) + code registres (3)',
        );
        return true;
      }

      case 'mech_conveyor': {
        if (!this.crankInstalled && consumeInstallableItem(this.inventory, 'manivelle')) {
          this.crankInstalled = true;
          this.callbacks.onSound?.('install_mech', { x: -34, y: 1, z: 29.8 });
          this.callbacks.onSubtitle?.('Manivelle installée sur le convoyeur.', 2.6);
          if (this.beltInstalled) this.callbacks.onSplit?.('cyclone_conveyor', 'Convoyeur réparé');
          return true;
        }
        if (!this.beltInstalled && consumeInstallableItem(this.inventory, 'courroie')) {
          this.beltInstalled = true;
          this.callbacks.onSound?.('install_mech', { x: -34, y: 1, z: 29.8 });
          this.callbacks.onSubtitle?.('Courroie installée sur le convoyeur.', 2.6);
          if (this.crankInstalled) this.callbacks.onSplit?.('cyclone_conveyor', 'Convoyeur réparé');
          return true;
        }
        return false;
      }

      case 'mech_cyclone_console': {
        if (!this.crankInstalled || !this.beltInstalled) return false;
        if (!this.leverInstalled) {
          if (!consumeInstallableItem(this.inventory, 'levier')) return false;
          this.leverInstalled = true;
        }
        this.cycloneTimer = CYCLONE_GALLERY_DURATION;
        this.cycloneCycleCount++;
        this.setDoor('door_cyclone_gallery', true);
        this.callbacks.onSound?.('cyclone_start', { x: -23, y: 3.2, z: 42 });
        this.emitNoise('cyclone_start', { x: -23, y: 3.2, z: 42 }, 42, 0.95);
        this.callbacks.onSubtitle?.('Cycle Cyclone Express lancé ! Galerie ouverte pendant 45 secondes !', 4);
        this.callbacks.onSplit?.('cyclone_launch', 'Cycle Cyclone lancé');
        return true;
      }

      case 'mech_cyclone_brake': {
        this.cycloneBrakePulled = true;
        this.setDoor('door_cyclone_exit', true);
        this.callbacks.onSound?.('brake_pull', { x: -39.5, y: 4.2, z: 42.5 });
        this.callbacks.onSubtitle?.('Frein de secours abaissé ! Descendez vers la route !', 3.5);
        return true;
      }

      case 'mech_wheel_auth': {
        if (hasItem(this.inventory, 'badge_carmin')) {
          this.wheelAuthorized = true;
          this.callbacks.onSound?.('door_unlock', { x: -10.5, y: 1.2, z: 22.5 });
          this.callbacks.onSubtitle?.('Autorisation de la Grande Roue validée (Badge carmin).', 3);
          this.callbacks.onSplit?.('wheel_auth', 'Grande Roue autorisée');
          return true;
        }
        this.callbacks.onOpenKeypad?.(
          'mech_wheel_auth',
          'Panneau d’autorisation — Grande Roue',
          4,
          this.wheelNoteRead
            ? `Code noté : ${this.seedData.codes.wheelPanel}`
            : 'Badge carmin ou code 4 chiffres (Laguna)',
        );
        return true;
      }

      case 'mech_wheel_drive': {
        if (!this.batteryInstalled && consumeInstallableItem(this.inventory, 'batterie')) {
          this.batteryInstalled = true;
          this.callbacks.onSound?.('install_electric', { x: 9.2, y: 1.1, z: 25 });
          this.callbacks.onSubtitle?.('Batterie haute tension installée sur la Grande Roue.', 2.6);
          if (this.coilInstalled) this.callbacks.onSplit?.('wheel_parts', 'Moteur Roue alimenté');
          return true;
        }
        if (!this.coilInstalled && consumeInstallableItem(this.inventory, 'bobine')) {
          this.coilInstalled = true;
          this.callbacks.onSound?.('install_electric', { x: 9.2, y: 1.1, z: 25 });
          this.callbacks.onSubtitle?.('Bobine de traction installée sur la Grande Roue.', 2.6);
          if (this.batteryInstalled) this.callbacks.onSplit?.('wheel_parts', 'Moteur Roue alimenté');
          return true;
        }
        return false;
      }

      case 'mech_wheel_gondola': {
        if (!this.wheelAuthorized || !this.batteryInstalled || !this.coilInstalled) return false;
        this.gondola.active = true;
        this.gondola.elapsed = 0;
        this.callbacks.onSound?.('gondola_start', { x: 0, y: 4.5, z: 39 });
        this.emitNoise('wheel_gondola', { x: 0, y: 4.5, z: 39 }, 36, 0.85);
        this.callbacks.onSubtitle?.('Embarquement dans la Nacelle — transit en cours (12 secondes)...', 4);
        return true;
      }

      case 'mech_wheel_hatch': {
        this.wheelHatchOpen = true;
        this.setDoor('door_wheel_exit', true);
        this.callbacks.onSound?.('gate_open', { x: 0, y: 4.2, z: 44.5 });
        this.callbacks.onSubtitle?.('Trappe du palier extérieur ouverte ! Descendez la passerelle !', 3.5);
        return true;
      }

      // Optional Attractions (noise events + shortcuts!)
      case 'attr_carousel': {
        this.carouselTimer = CAROUSEL_PLAY_DURATION;
        this.callbacks.onSound?.('carousel_waltz', { x: 0, y: 2, z: 0 });
        this.emitNoise('carousel', { x: 0, y: 1.5, z: 0 }, 48, 1.0);
        this.callbacks.onSubtitle?.('Le Carrousel entame sa valse (20 s) — le Directeur entend la musique !', 3.5);
        return true;
      }

      case 'attr_mirrors': {
        this.mirrorsActivated = true;
        this.setDoor('door_coulisses', true);
        this.callbacks.onSound?.('mirrors_chime', { x: -30, y: 1.5, z: 15 });
        this.emitNoise('mirrors', { x: -30, y: 1.5, z: 11 }, 36, 0.85);
        this.callbacks.onSubtitle?.('Les Miroirs pivotent : coulisses ouvertes vers l’Atelier Cyclone.', 3.2);
        return true;
      }

      case 'attr_theater': {
        this.theaterActivated = true;
        this.setDoor('door_costumes', true);
        this.callbacks.onSound?.('theater_bell', { x: -28, y: 1.5, z: -10 });
        this.emitNoise('theater', { x: -28, y: 1.5, z: -10 }, 38, 0.9);
        this.callbacks.onSubtitle?.('Rideau levé : passage des costumes ouvert vers le Parvis.', 3.2);
        return true;
      }

      case 'attr_pumps': {
        this.pumpsActivated = true;
        this.setDoor('door_laguna', true);
        this.callbacks.onSound?.('pumps_rumble', { x: 22, y: 1.5, z: 22 });
        this.emitNoise('pumps', { x: 22, y: 1.5, z: 22 }, 40, 0.92);
        this.callbacks.onSubtitle?.('Pompes de Laguna actives : corridor direct ouvert vers la Grande Roue.', 3.2);
        return true;
      }

      default:
        return false;
    }
  }

  private unlockRecordsSafe(): void {
    this.recordsSafeOpen = true;
    this.recordsNoteRead = true;
    const body = `Coffre des registres ouvert ! Seconde moitié du code du Portail : ${this.seedData.codes.recordsHalf}.`;
    this.addNotebookEntry({
      id: 'code_records',
      title: 'Portail — 2e moitié (Registres)',
      body,
      code: this.seedData.codes.recordsHalf,
    });
    this.callbacks.onSound?.('safe_open', { x: 11.2, y: 1.0, z: -29 });
    this.callbacks.onSubtitle?.(body, 4);
    this.callbacks.onOpenNote?.('Coffre des registres', body);
  }

  /** Submits a code entered on a keypad modal (timer continues running!). */
  submitKeypadCode(target: KeypadTargetId, entered: string): { ok: boolean; message: string } {
    const clean = entered.replace(/\D/g, '');
    switch (target) {
      case 'safe_records':
        if (clean === this.seedData.codes.recordsBackup) {
          this.unlockRecordsSafe();
          return { ok: true, message: 'Code de secours accepté !' };
        }
        this.callbacks.onSound?.('keypad_err');
        return { ok: false, message: 'Code incorrect.' };

      case 'safe_workshop':
        if (clean === this.seedData.codes.illusionsWorkshop) {
          this.workshopSafeOpen = true;
          for (const it of this.worldItems) {
            if (it.category === 'courroie') {
              it.inWorld = true;
              it.revealed = true;
            }
          }
          this.callbacks.onSound?.('safe_open', { x: -41, y: 1.0, z: 28 });
          this.callbacks.onSubtitle?.('Coffre à clavier ouvert : Courroie disponible !', 3.2);
          return { ok: true, message: 'Coffre ouvert : Courroie libérée.' };
        }
        this.callbacks.onSound?.('keypad_err');
        return { ok: false, message: 'Combinaison incorrecte.' };

      case 'mech_wheel_auth':
        if (clean === this.seedData.codes.wheelPanel) {
          this.wheelAuthorized = true;
          this.callbacks.onSound?.('door_unlock', { x: -10.5, y: 1.2, z: 22.5 });
          this.callbacks.onSubtitle?.('Autorisation de la Grande Roue validée par code !', 3);
          this.callbacks.onSplit?.('wheel_auth', 'Grande Roue autorisée');
          return { ok: true, message: 'Autorisation validée.' };
        }
        this.callbacks.onSound?.('keypad_err');
        return { ok: false, message: 'Code d’autorisation invalide.' };

      case 'keypad_portal':
        if (!this.fuseAInstalled || !this.fuseBInstalled) {
          return { ok: false, message: 'Fusibles A & B non installés au Dispatch.' };
        }
        if (clean === this.seedData.codes.portalFull) {
          this.portalCodeEntered = true;
          this.setDoor('door_portal', true);
          this.callbacks.onSound?.('gate_open', { x: 0, y: 2, z: -41.5 });
          this.emitNoise('portal_open', { x: 0, y: 2, z: -41.5 }, 44, 0.95);
          this.callbacks.onSubtitle?.('Les vantaux du Portail du Parvis s’ouvrent ! Franchissez le seuil !', 4);
          this.callbacks.onSplit?.('portal_open', 'Portail du Parvis ouvert');
          return { ok: true, message: 'Portail déverrouillé !' };
        }
        this.callbacks.onSound?.('keypad_err');
        return { ok: false, message: 'Code du Portail incorrect (bureau + registres).' };
    }
  }

  dropSelected(playerFeetPos: Vec3): ItemCategory | null {
    if (this.gondola.active) return null;
    const groundedPos: Vec3 = {
      x: playerFeetPos.x,
      y: this.physics.sampleFloorHeight(playerFeetPos.x, playerFeetPos.z, playerFeetPos.y).y,
      z: playerFeetPos.z,
    };
    const dropped = dropSelectedItem(this.inventory, this.worldItems, groundedPos);
    if (dropped) {
      this.callbacks.onSound?.('drop', groundedPos);
      this.callbacks.onSubtitle?.(`${ITEM_CATALOG[dropped].name} posé au sol.`, 2);
    }
    return dropped;
  }

  getObjectiveSummary(): Array<{ route: ExitRouteId; title: string; steps: Array<{ label: string; done: boolean }> }> {
    return [
      {
        route: 'portal',
        title: 'Portail du Parvis',
        steps: [
          { label: 'Ouvrir bureau des guichets & lire 1re moitié', done: this.officeNoteRead },
          { label: 'Ouvrir coffre des registres (clé ou secours) & lire 2e moitié', done: this.recordsNoteRead },
          { label: 'Installer Fusibles A & B au Dispatch (−1)', done: this.fuseAInstalled && this.fuseBInstalled },
          { label: 'Saisir le code 6 chiffres sous l’horloge et sortir', done: this.portalCodeEntered },
        ],
      },
      {
        route: 'cyclone',
        title: 'Cyclone Express',
        steps: [
          { label: 'Lire billet des Illusions & ouvrir coffre atelier (Courroie)', done: this.workshopSafeOpen },
          { label: 'Installer Manivelle & Courroie sur le convoyeur', done: this.crankInstalled && this.beltInstalled },
          { label: 'Installer le Levier et lancer un cycle (45 s)', done: this.cycloneCycleCount > 0 },
          { label: 'Traverser la galerie, abaisser le frein de secours et sortir', done: this.cycloneBrakePulled },
        ],
      },
      {
        route: 'wheel',
        title: 'Nacelle de la Roue',
        steps: [
          { label: 'Ouvrir cabine superviseur (Ticket) & autoriser (Carmin ou code)', done: this.wheelAuthorized },
          { label: 'Activer Dispatch & ouvrir coffre électrique (Batterie/Bobine)', done: this.electricSafeOpen },
          { label: 'Installer Batterie & Bobine sur le moteur de la Roue', done: this.batteryInstalled && this.coilInstalled },
          { label: 'Transit Nacelle (12 s), ouvrir la trappe extérieure et sortir', done: this.wheelHatchOpen },
        ],
      },
    ];
  }
}
