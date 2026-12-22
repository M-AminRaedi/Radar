export function setUiStyleMarker(element, markers) {
  element.dataset.uiStyle = String(markers || "")
    .split(/\s+/)
    .filter(Boolean)
    .map((className) => {
      let hash = 0x811c9dc5;
      for (const char of className) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
      return `ui-${(hash >>> 0).toString(16)}`;
    })
    .join(" ");
}

function setState(element, name, enabled) {
  const markers = new Set((element.dataset.ui || "").split(/\s+/).filter(Boolean));
  if (enabled) markers.add(name); else markers.delete(name);
  if (markers.size) element.dataset.ui = [...markers].join(" "); else delete element.dataset.ui;
  element.classList.toggle(name, enabled);
  return enabled;
}
export function toggleUiState(element, name, force) {
  return setState(element, name, force === undefined ? !hasUiState(element, name) : Boolean(force));
}
export function addUiState(element, name) { setState(element, name, true); }
export function removeUiState(element, name) { setState(element, name, false); }
export function hasUiState(element, name) { return (element.dataset.ui || "").split(/\s+/).includes(name); }
