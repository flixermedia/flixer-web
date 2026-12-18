<script setup lang="ts">
import axios from "axios";
import { onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import UiButton from "../components/ui/UiButton.vue";

const route = useRoute();
const sessionId = String(route.params.sessionId ?? "");
const token = String(route.query.t ?? "");

const loading = ref(true);
const submitting = ref(false);
const error = ref<string | null>(null);
const session = ref<{
	sessionId: string;
	title: string;
	kind: "buy" | "rent";
	currency: string;
	amountMinor: number;
	rentalHours: number | null;
	status: string;
	returnUrl: string;
} | null>(null);
const paymentMethodRef = ref("");

function formatAmount(minor: number, currency: string) {
	return new Intl.NumberFormat(undefined, { style: "currency", currency: currency.toUpperCase() }).format(minor / 100);
}

onMounted(async () => {
	try {
		const res = await axios.get(`/api/v1/payments/federated/sessions/${encodeURIComponent(sessionId)}`, { params: { t: token } });
		session.value = res.data;
	} catch (err: unknown) {
		const e = err as { response?: { data?: { message?: string } }; message?: string };
		error.value = e?.response?.data?.message || e?.message || "Failed to load checkout session.";
	} finally {
		loading.value = false;
	}
});

async function submitPayment() {
	if (!session.value) return;
	submitting.value = true;
	error.value = null;
	try {
		const res = await axios.post(`/api/v1/payments/federated/sessions/${encodeURIComponent(sessionId)}/pay`, {
			t: token,
			paymentMethodId: paymentMethodRef.value.trim(),
			sourceId: paymentMethodRef.value.trim(),
		});
		if (res.data?.status === "paid" && res.data?.returnUrl) {
			window.location.href = res.data.returnUrl;
		}
	} catch (err: unknown) {
		const e = err as { response?: { data?: { message?: string } }; message?: string };
		error.value = e?.response?.data?.message || e?.message || "Payment failed.";
	} finally {
		submitting.value = false;
	}
}
</script>

<template>
	<div class="flex min-h-screen items-center justify-center bg-flixer-background p-4 text-flixer-text">
		<div class="w-full max-w-md rounded-xl border border-white/10 bg-flixer-surface p-6 shadow-2xl space-y-5">
			<div class="text-xs font-semibold uppercase tracking-wider text-flixer-accent">Content Owner Checkout</div>
			<div v-if="loading" class="text-sm text-flixer-muted">Loading checkout session...</div>
			<div v-else-if="error && !session" class="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">{{ error }}</div>
			<template v-else-if="session">
				<div>
					<h1 class="text-xl font-bold text-white">{{ session.title }}</h1>
					<p class="mt-1 text-sm text-flixer-muted">
						{{ session.kind === "rent" ? `Rental (${session.rentalHours ?? 48}h)` : "Purchase" }} ·
						<span class="font-semibold text-white">{{ formatAmount(session.amountMinor, session.currency) }}</span>
					</p>
				</div>
				<div v-if="error" class="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">{{ error }}</div>
				<div class="space-y-2">
					<label class="block text-xs font-medium text-flixer-muted">Payment Token / Card Reference</label>
					<input
						v-model="paymentMethodRef"
						type="text"
						placeholder="pm_... or cnon:..."
						class="w-full rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white focus:border-flixer-accent focus:outline-none"
					/>
				</div>
				<div class="flex items-center gap-2">
					<UiButton variant="primary" :loading="submitting" @click="submitPayment">
						Pay {{ formatAmount(session.amountMinor, session.currency) }}
					</UiButton>
					<a :href="session.returnUrl" class="text-xs text-flixer-muted hover:text-white underline">Cancel & Return</a>
				</div>
			</template>
		</div>
	</div>
</template>
