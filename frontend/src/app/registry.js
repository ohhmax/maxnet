// MAXNET Router OS — Window Action Registry
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.

const _registered = new Set();

/**
 * Registers feature actions onto the global window scope with duplicate detection.
 */
export function registerActions(namespace, actions) {
  if (!actions || typeof actions !== 'object') return;
  for (const [key, val] of Object.entries(actions)) {
    if (_registered.has(key)) {
      console.warn(`[MAXNET registry] Duplicate action override ignored/updated: ${namespace}.${key}`);
    }
    _registered.add(key);
    window[key] = val;
  }
}

export function getRegisteredActionCount() {
  return _registered.size;
}
