/**
 * Physical 2-slot inventory with real item transactions:
 * - Select slot 0/1 via keys 1/2 or scroll wheel
 * - Pickup into empty slot, or swap selected slot with floor item if both full
 * - Drop selected item at player's feet
 * - Reusable items (badges/keys/ticket) remain in slot; installed parts free slot
 */

import { type ItemCategory, ITEM_CATALOG } from './catalog';
import { type Vec3 } from '../physics/math';

export interface WorldItemEntity {
  readonly uid: string;
  readonly category: ItemCategory;
  pos: Vec3;
  inWorld: boolean;
  /** False when hidden inside a locked safe until opened. */
  revealed: boolean;
}

export interface InventoryState {
  slots: [ItemCategory | null, ItemCategory | null];
  selectedSlot: 0 | 1;
}

export function createInventory(): InventoryState {
  return {
    slots: [null, null],
    selectedSlot: 0,
  };
}

export function getSelectedItem(inv: InventoryState): ItemCategory | null {
  return inv.slots[inv.selectedSlot];
}

export function hasItem(inv: InventoryState, cat: ItemCategory): boolean {
  return inv.slots[0] === cat || inv.slots[1] === cat;
}

export function selectSlot(inv: InventoryState, slot: 0 | 1): void {
  inv.selectedSlot = slot;
}

export function cycleSlot(inv: InventoryState): void {
  inv.selectedSlot = inv.selectedSlot === 0 ? 1 : 0;
}

/**
 * Picks up `worldItem`. If a slot is empty, puts it into the selected slot if empty,
 * otherwise into the other empty slot. If both slots are full, swaps the currently
 * selected slot with `worldItem` and places the old item on the ground at `dropPos`.
 */
export function pickupWorldItem(
  inv: InventoryState,
  worldItem: WorldItemEntity,
  allWorldItems: WorldItemEntity[],
  dropPos: Vec3,
): { picked: ItemCategory; swappedOut: ItemCategory | null } {
  if (!worldItem.inWorld || !worldItem.revealed) {
    throw new Error(`Item ${worldItem.uid} is not available in world`);
  }

  let targetSlot: 0 | 1 = inv.selectedSlot;
  let swappedOut: ItemCategory | null = null;

  if (inv.slots[inv.selectedSlot] === null) {
    targetSlot = inv.selectedSlot;
  } else if (inv.slots[1 - inv.selectedSlot] === null) {
    targetSlot = (1 - inv.selectedSlot) as 0 | 1;
  } else {
    targetSlot = inv.selectedSlot;
    swappedOut = inv.slots[targetSlot];
  }

  worldItem.inWorld = false;
  inv.slots[targetSlot] = worldItem.category;
  inv.selectedSlot = targetSlot;

  if (swappedOut !== null) {
    // Re-materialize the swapped-out item's WorldItemEntity at dropPos
    const swappedEntity = allWorldItems.find((e) => e.category === swappedOut && !e.inWorld);
    if (swappedEntity) {
      swappedEntity.pos = { x: dropPos.x, y: dropPos.y, z: dropPos.z };
      swappedEntity.inWorld = true;
      swappedEntity.revealed = true;
    } else {
      allWorldItems.push({
        uid: `dropped_${swappedOut}_${allWorldItems.length}`,
        category: swappedOut,
        pos: { x: dropPos.x, y: dropPos.y, z: dropPos.z },
        inWorld: true,
        revealed: true,
      });
    }
  }

  return { picked: worldItem.category, swappedOut };
}

export function dropSelectedItem(
  inv: InventoryState,
  allWorldItems: WorldItemEntity[],
  dropPos: Vec3,
): ItemCategory | null {
  const cat = inv.slots[inv.selectedSlot];
  if (!cat) return null;
  inv.slots[inv.selectedSlot] = null;

  const existing = allWorldItems.find((e) => e.category === cat && !e.inWorld);
  if (existing) {
    existing.pos = { x: dropPos.x, y: dropPos.y, z: dropPos.z };
    existing.inWorld = true;
    existing.revealed = true;
  } else {
    allWorldItems.push({
      uid: `dropped_${cat}_${allWorldItems.length}`,
      category: cat,
      pos: { x: dropPos.x, y: dropPos.y, z: dropPos.z },
      inWorld: true,
      revealed: true,
    });
  }
  return cat;
}

/**
 * Installs/consumes an installable part from inventory (either slot, prioritizing selected).
 * Badges and keys are reusable and are never removed.
 */
export function consumeInstallableItem(inv: InventoryState, cat: ItemCategory): boolean {
  const spec = ITEM_CATALOG[cat];
  if (spec.reusable) return hasItem(inv, cat);

  if (inv.slots[inv.selectedSlot] === cat) {
    inv.slots[inv.selectedSlot] = null;
    return true;
  }
  const other = (1 - inv.selectedSlot) as 0 | 1;
  if (inv.slots[other] === cat) {
    inv.slots[other] = null;
    return true;
  }
  return false;
}
