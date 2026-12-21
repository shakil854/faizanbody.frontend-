// Reference-counted guard to prevent GST Calculator auto-lock from triggering
// when the user opens an in-app OS flow (Camera, Gallery, or File Picker).
let activeSuspensions = 0;
let graceUntil = 0;

export function beginCalcLockSuspend() {
  activeSuspensions += 1;
}

export function endCalcLockSuspend(graceMs = 1200) {
  activeSuspensions = Math.max(0, activeSuspensions - 1);
  if (graceMs > 0) {
    graceUntil = Math.max(graceUntil, Date.now() + graceMs);
  }
}

export function isCalcLockSuspended() {
  return activeSuspensions > 0 || Date.now() < graceUntil;
}

