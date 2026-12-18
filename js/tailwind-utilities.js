function setState(element, name, enabled, utilities = "") {
  const markers = new Set((element.dataset.ui || "").split(/\s+/).filter(Boolean));
  if (enabled) markers.add(name); else markers.delete(name);
  if (markers.size) element.dataset.ui = [...markers].join(" "); else delete element.dataset.ui;
  utilities.split(/\s+/).filter(Boolean).forEach((token) => element.classList.toggle(token, enabled));
  return enabled;
}
export function toggleUtilityClass(element, name, force, utilities = "") {
  return setState(element, name, force === undefined ? !hasUtilityClass(element, name) : Boolean(force), utilities);
}
export function addUtilityClass(element, name, utilities = "") { setState(element, name, true, utilities); }
export function removeUtilityClass(element, name, utilities = "") { setState(element, name, false, utilities); }
export function hasUtilityClass(element, name) { return (element.dataset.ui || "").split(/\s+/).includes(name); }
