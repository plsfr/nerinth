import { buildLocaleMessages, createMessageCompiler } from '@modrinth/ui'
import englishUi from '@modrinth/ui/src/locales/en-US/index.json'
import { createI18n } from 'vue-i18n'

import englishApp from './locales/en-US/index.json'

const i18n = createI18n({
	legacy: false,
	locale: 'en-US',
	fallbackLocale: 'en-US',
	messageCompiler: createMessageCompiler(),
	missingWarn: false,
	fallbackWarn: false,
	messages: buildLocaleMessages({
		'./app/en-US/index.json': { default: englishApp },
		'./ui/en-US/index.json': { default: englishUi },
	}),
})

export async function setLocale(_requestedLocale: string): Promise<void> {
	i18n.global.locale.value = 'en-US'
}

export default i18n
