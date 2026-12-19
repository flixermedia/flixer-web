import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ADMIN_TAB_IDS, pagesOf, type AdminTabItem } from '../components/admin/adminNav'
import { useCompanions } from './useCompanions'

/** The admin tab bar with its dropdown pages, labelled in the current language. */
export function useAdminTabs() {
  const { t } = useI18n()
  const { companions } = useCompanions()
  return computed<AdminTabItem[]>(() =>
    ADMIN_TAB_IDS.filter((id) => {
      if (id === 'ai' && !companions.value.ai) return false
      return true
    }).map((id) => ({
      id,
      label: t(`admin.groups.${id}`),
      pages: pagesOf(id)
        .filter((page) => !(page.startsWith('fetcher') && !companions.value.fetcher))
        .map((page) => ({ id: page, label: t(`admin.pages.${page}`) })),
    })),
  )
}
