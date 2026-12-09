import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getDjConfig } from '../api/radio'

const cachedCanUseDj = ref<boolean | null>(null)
let inflight: Promise<boolean> | null = null

async function resolveCanUseDj(): Promise<boolean> {
  if (cachedCanUseDj.value !== null) return cachedCanUseDj.value
  if (!inflight) {
    inflight = getDjConfig()
      .then((cfg) => {
        cachedCanUseDj.value = cfg.canUseDj
        return cfg.canUseDj
      })
      .catch(() => false)
      .finally(() => {
        inflight = null
      })
  }
  return inflight
}

export function useFlixerDjAccess() {
  const router = useRouter()
  const canUseDj = ref(cachedCanUseDj.value === true)

  onMounted(async () => {
    canUseDj.value = await resolveCanUseDj()
  })

  function openFlixerDj(crateId?: string) {
    const resolved = router.resolve({
      name: 'flixer-dj-studio',
      query: crateId ? { crate: crateId } : undefined,
    })
    window.open(resolved.href, '_blank', 'noopener')
  }

  return {
    canUseDj,
    openFlixerDj,
  }
}
