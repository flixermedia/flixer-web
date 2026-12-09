import { storeToRefs } from "pinia";
import { useFavoritesStore } from "../stores/favorites";
import { ensurePinia } from "../stores/pinia";

export function useFavorites() {
	const store = useFavoritesStore(ensurePinia());
	const { favoriteIds, favoritePersonIds } = storeToRefs(store);

	return {
		favoriteIds,
		favoritePersonIds,
		load: store.load,
		loadPeople: store.loadPeople,
		toggle: store.toggle,
		togglePerson: store.togglePerson,
		isFavorite: store.isFavorite,
		isFavoritePerson: store.isFavoritePerson,
	};
}
