import { getFavorites, saveFavorites } from "./storage.js";

export function toggleFavorite(articleId) {
  const favorites = getFavorites();
  const isFavorite = favorites.includes(articleId);
  const updated = isFavorite
    ? favorites.filter((id) => id !== articleId)
    : [...favorites, articleId];
  saveFavorites(updated);
  return !isFavorite;
}

export function removeFavorite(articleId) {
  saveFavorites(getFavorites().filter((id) => id !== articleId));
}
