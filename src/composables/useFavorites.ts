import { storeToRefs } from "pinia";
import { useFavoritesStore } from "../stores/favorites";
import { ensurePinia } from "../stores/pinia";

export function useFavorites() {
	const store = useFavoritesStore(ensurePinia());
	const { favoriteIds } = storeToRefs(store);

	return {
		favoriteIds,
		load: store.load,
		toggle: store.toggle,
		isFavorite: store.isFavorite,
	};
}
