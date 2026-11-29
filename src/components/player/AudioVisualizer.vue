<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useAudioPlayer } from "../../composables/useAudioPlayer";

const props = withDefaults(
	defineProps<{
		mode?: "bars" | "waveform";
	}>(),
	{ mode: "bars" },
);

const player = useAudioPlayer();
const canvas = ref<HTMLCanvasElement | null>(null);
const reducedMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let frameId = 0;

function draw() {
	const el = canvas.value;
	if (!el || reducedMotion || !player.isPlaying.value || document.hidden) {
		frameId = 0;
		return;
	}
	const ctx = el.getContext("2d");
	if (!ctx) return;

	const bins = player.graph.analyserBinCount();
	const data = new Uint8Array(bins);
	const ok = props.mode === "waveform" ? player.graph.getWaveformData(data) : player.graph.getFrequencyData(data);

	ctx.clearRect(0, 0, el.width, el.height);
	const accent = getComputedStyle(document.documentElement).getPropertyValue("--flixer-accent").trim() || "#e50914";

	if (ok) {
		if (props.mode === "waveform") {
			ctx.lineWidth = 2;
			ctx.strokeStyle = accent;
			ctx.beginPath();
			const slice = el.width / bins;
			for (let i = 0; i < bins; i++) {
				const v = data[i] / 128;
				const y = (v * el.height) / 2;
				if (i === 0) ctx.moveTo(0, y);
				else ctx.lineTo(i * slice, y);
			}
			ctx.stroke();
		} else {
			const barCount = Math.min(32, bins);
			const gap = 3;
			const barWidth = (el.width - gap * (barCount - 1)) / barCount;
			ctx.fillStyle = accent;
			for (let i = 0; i < barCount; i++) {
				const value = data[i] / 255;
				const height = Math.max(2, value * el.height);
				ctx.fillRect(i * (barWidth + gap), el.height - height, barWidth, height);
			}
		}
	}
	frameId = requestAnimationFrame(draw);
}

function start() {
	if (!frameId && player.isPlaying.value && !reducedMotion) {
		frameId = requestAnimationFrame(draw);
	}
}

function stop() {
	if (frameId) {
		cancelAnimationFrame(frameId);
		frameId = 0;
	}
}

watch(() => player.isPlaying.value, (playing) => {
	if (playing) start();
	else stop();
});

onMounted(() => start());
onBeforeUnmount(() => stop());
</script>

<template>
	<canvas ref="canvas" width="320" height="48" class="h-12 w-full opacity-80" aria-hidden="true"></canvas>
</template>
