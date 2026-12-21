<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRouter } from "vue-router";

const router = useRouter();
const visible = ref(false);
const progress = ref(0);

let showTimer: ReturnType<typeof setTimeout> | undefined;
let trickleTimer: ReturnType<typeof setInterval> | undefined;
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let removeBefore: (() => void) | undefined;
let removeAfter: (() => void) | undefined;
let removeError: (() => void) | undefined;

function clearTimers() {
	if (showTimer) clearTimeout(showTimer);
	if (trickleTimer) clearInterval(trickleTimer);
	if (hideTimer) clearTimeout(hideTimer);
	showTimer = undefined;
	trickleTimer = undefined;
	hideTimer = undefined;
}

function start() {
	clearTimers();
	// Delay slightly so cached instant transitions do not flicker.
	showTimer = setTimeout(() => {
		visible.value = true;
		progress.value = 18;
		trickleTimer = setInterval(() => {
			if (progress.value < 88) {
				progress.value = Math.min(88, progress.value + Math.max(1, (90 - progress.value) * 0.14));
			}
		}, 180);
	}, 60);
}

function finish() {
	clearTimers();
	if (!visible.value) return;
	progress.value = 100;
	hideTimer = setTimeout(() => {
		visible.value = false;
		progress.value = 0;
	}, 180);
}

onMounted(() => {
	removeBefore = router.beforeEach((to, from) => {
		if (to.fullPath !== from.fullPath) start();
	});
	removeAfter = router.afterEach(() => {
		finish();
	});
	removeError = router.onError(() => {
		finish();
	});
});

onBeforeUnmount(() => {
	clearTimers();
	removeBefore?.();
	removeAfter?.();
	removeError?.();
});
</script>

<template>
	<div
		v-if="visible"
		role="progressbar"
		aria-label="Navigating"
		:aria-valuenow="Math.round(progress)"
		aria-valuemin="0"
		aria-valuemax="100"
		class="pointer-events-none fixed inset-x-0 top-0 z-[9999] h-0.5 overflow-hidden bg-transparent"
	>
		<div
			class="h-full bg-gradient-to-r from-flixer-primary via-flixer-accent to-flixer-primary shadow-[0_0_8px_var(--color-flixer-accent)] transition-[width] duration-150 ease-out"
			:style="{ width: `${progress}%` }"
		/>
	</div>
</template>
