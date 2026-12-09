import { defineStore } from "pinia";
import { ref } from "vue";
import { addFavorite, addFavoritePerson, getFavoriteIds, getFavoritePersonIds, removeFavorite, removeFavoritePerson } from "../api";
import { catchError } from "../utils/catchError";
import { registerSessionReset } from "./pinia";

/** Shared favorite item IDs with deduplicated loading and optimistic toggles. */
export const useFavoritesStore = defineStore("favorites", () => {
	const favoriteIds = ref<Set<string>>(new Set());
	const favoritePersonIds = ref<Set<string>>(new Set());
	let loadPromise: Promise<void> | null = null;
	let loadPeoplePromise: Promise<void> | null = null;
	const revisions = new Map<string, number>();
	const operations = new Map<string, Promise<void>>();

	async function load(): Promise<void> {
		if (!loadPromise) {
			loadPromise = getFavoriteIds()
				.then(({ ids }) => {
					favoriteIds.value = new Set(ids);
				})
				.catch((error: unknown) => {
					loadPromise = null;
					throw error;
				});
		}
		return loadPromise;
	}

	async function toggle(itemId: string): Promise<void> {
		const wasFavorite = favoriteIds.value.has(itemId);
		const shouldFavorite = !wasFavorite;
		const revision = (revisions.get(itemId) ?? 0) + 1;
		revisions.set(itemId, revision);
		const next = new Set(favoriteIds.value);
		if (shouldFavorite) next.add(itemId);
		else next.delete(itemId);
		favoriteIds.value = next;

		const previous = operations.get(itemId) ?? Promise.resolve();
		const operation = previous
			.catch(() => undefined)
			.then(async () => {
				const [error] = await catchError(shouldFavorite ? addFavorite(itemId) : removeFavorite(itemId));
				if (error) {
					if (revisions.get(itemId) === revision) {
						const rolledBack = new Set(favoriteIds.value);
						if (wasFavorite) rolledBack.add(itemId);
						else rolledBack.delete(itemId);
						favoriteIds.value = rolledBack;
					}
					throw error;
				}
			});
		operations.set(itemId, operation);
		try {
			await operation;
		} finally {
			if (operations.get(itemId) === operation) operations.delete(itemId);
		}
	}

	function isFavorite(itemId: string): boolean {
		return favoriteIds.value.has(itemId);
	}

	async function loadPeople(): Promise<void> {
		if (!loadPeoplePromise) {
			loadPeoplePromise = getFavoritePersonIds()
				.then(({ ids }) => {
					favoritePersonIds.value = new Set(ids);
				})
				.catch((error: unknown) => {
					loadPeoplePromise = null;
					throw error;
				});
		}
		return loadPeoplePromise;
	}

	async function togglePerson(personId: string): Promise<void> {
		const key = `person:${personId}`;
		const wasFavorite = favoritePersonIds.value.has(personId);
		const shouldFavorite = !wasFavorite;
		const revision = (revisions.get(key) ?? 0) + 1;
		revisions.set(key, revision);
		const next = new Set(favoritePersonIds.value);
		if (shouldFavorite) next.add(personId);
		else next.delete(personId);
		favoritePersonIds.value = next;

		const previous = operations.get(key) ?? Promise.resolve();
		const operation = previous
			.catch(() => undefined)
			.then(async () => {
				const [error] = await catchError(shouldFavorite ? addFavoritePerson(personId) : removeFavoritePerson(personId));
				if (error) {
					if (revisions.get(key) === revision) {
						const rolledBack = new Set(favoritePersonIds.value);
						if (wasFavorite) rolledBack.add(personId);
						else rolledBack.delete(personId);
						favoritePersonIds.value = rolledBack;
					}
					throw error;
				}
			});
		operations.set(key, operation);
		try {
			await operation;
		} finally {
			if (operations.get(key) === operation) operations.delete(key);
		}
	}

	function isFavoritePerson(personId: string): boolean {
		return favoritePersonIds.value.has(personId);
	}

	function reset(): void {
		favoriteIds.value = new Set();
		favoritePersonIds.value = new Set();
		loadPromise = null;
		loadPeoplePromise = null;
		revisions.clear();
		operations.clear();
	}

	registerSessionReset(reset);

	return { favoriteIds, favoritePersonIds, load, loadPeople, toggle, togglePerson, isFavorite, isFavoritePerson, reset };
});
