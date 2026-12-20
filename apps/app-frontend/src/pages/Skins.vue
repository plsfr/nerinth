<script setup lang="ts">
import {
	CheckIcon,
	EditIcon,
	EyeIcon,
	PlusIcon,
	RotateCounterClockwiseIcon,
	SpinnerIcon,
	UploadIcon,
} from '@modrinth/assets'
import {
	Button,
	commonMessages,
	defineMessages,
	injectNotificationManager,
	SkinPreviewRenderer,
	Toggle,
	useFileDropTarget,
	useVIntl,
} from '@modrinth/ui'
import { arrayBufferToBase64 } from '@modrinth/utils'
import { useQuery } from '@tanstack/vue-query'
import { open } from '@tauri-apps/plugin-dialog'
import { computedAsync } from '@vueuse/core'
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import EarsModIcon from '@/assets/skins/ears-mod.png'
import EditSkinModal from '@/components/ui/skin/EditSkinModal.vue'
import { skinMessages } from '@/components/ui/skin/messages'
import { useAppSettings } from '@/composables/use-app-settings.ts'
import { injectMinecraftAccounts } from '@/features/minecraft-accounts/context'
import { deleteLegacySkinPreviewStorage } from '@/features/skins/legacy-preview-storage'
import { check_reachable, get_default_user, users } from '@/helpers/auth'
import type { Cape, Skin, SkinTextureUrl } from '@/helpers/skins.ts'
import {
	equip_skin,
	flush_pending_skin_change,
	flush_pending_skin_change_for_profile,
	get_available_capes,
	get_available_skins,
	get_dragged_skin_data,
	get_normalized_skin_texture,
	normalize_skin_texture,
	save_custom_skin,
} from '@/helpers/skins.ts'
import { getSkinEars } from '@/platform/app-lib/skins/commands'

const PENDING_SKIN_REFRESH_DELAY_MS = 11_000
const EARS_NOTICE_PLACEHOLDER = '__EARS_MOD_NAME__'
const messages = defineMessages({
	rateLimitTitle: {
		id: 'app.skins.rate-limit.title',
		defaultMessage: 'Slow down!',
	},
	rateLimitText: {
		id: 'app.skins.rate-limit.text',
		defaultMessage:
			"You're changing your skin too frequently. Mojang's servers have temporarily blocked further requests. Please wait a moment before trying again.",
	},
	droppedFileErrorTitle: {
		id: 'app.skins.dropped-file-error.title',
		defaultMessage: 'Error processing file',
	},
	droppedFileErrorText: {
		id: 'app.skins.dropped-file-error.text',
		defaultMessage: 'Failed to read the dropped file.',
	},
	reorderSkinErrorTitle: {
		id: 'app.skins.reorder-error.title',
		defaultMessage: 'Failed to reorder skins',
	},
	reorderSkinErrorText: {
		id: 'app.skins.reorder-error.text',
		defaultMessage: 'Your skin order could not be saved.',
	},
	previewingBadge: {
		id: 'app.skins.previewing-badge',
		defaultMessage: 'Previewing',
	},
	applyButton: {
		id: 'app.skins.apply-button',
		defaultMessage: 'Apply',
	},
	demoApplyTooltip: {
		id: 'app.skins.demo.apply-tooltip',
		defaultMessage: 'Sign in to apply skins.',
	},
	editSkinButton: {
		id: 'app.skins.preview.edit-button',
		defaultMessage: 'Edit skin',
	},
	earsFeatureNotice: {
		id: 'app.skins.ears-feature-notice',
		defaultMessage: 'This skin uses features from the {ears} mod',
	},
	toggleEarsFeaturesOff: {
		id: 'app.skins.toggle-ears-features-off',
		defaultMessage: 'Toggle off',
	},
	toggleEarsFeaturesOn: {
		id: 'app.skins.toggle-ears-features-on',
		defaultMessage: 'Toggle on',
	},
	dropToAddSkin: {
		id: 'app.skins.drop-to-add',
		defaultMessage: 'Drop a skin file to add it',
	},
})

const editSkinModal = useTemplateRef('editSkinModal')
const skinDropTarget = useTemplateRef<HTMLElement>('skinDropTarget')

const { formatMessage } = useVIntl()
const notifications = injectNotificationManager()
const { addNotification, handleError } = notifications

const appSettings = useAppSettings()
const skins = ref<Skin[]>([])
const capes = ref<Cape[]>([])
const offline = ref(!navigator.onLine)

const minecraftAccounts = injectMinecraftAccounts()
const currentUser = ref(undefined)
const currentUserId = ref<string | undefined>(undefined)

const username = computed(() => currentUser.value?.profile?.name ?? undefined)
const selectedSkin = ref<Skin | null>(null)
const isApplyingSkin = ref(false)
const earsFeaturesEnabled = ref(true)
const selectedSkinHasEarsFeatures = ref(false)

const originalSelectedSkin = ref<Skin | null>(null)
const earsFeatureNoticeParts = computed(() => {
	const notice = formatMessage(messages.earsFeatureNotice, {
		ears: EARS_NOTICE_PLACEHOLDER,
	})
	const placeholderIndex = notice.indexOf(EARS_NOTICE_PLACEHOLDER)

	if (placeholderIndex === -1) {
		return {
			before: notice,
			after: '',
			hasEarsLink: false,
		}
	}

	return {
		before: notice.slice(0, placeholderIndex),
		after: notice.slice(placeholderIndex + EARS_NOTICE_PLACEHOLDER.length),
		hasEarsLink: true,
	}
})

const authServerQuery = useQuery({
	queryKey: ['authServerReachability'],
	queryFn: async () => {
		await check_reachable()
		return true
	},
	refetchInterval: 5 * 60 * 1000,
	retry: false,
	refetchOnWindowFocus: false,
})
const currentCape = computed(() => {
	if (selectedSkin.value?.cape_id) {
		const overrideCape = capes.value.find((c) => c.id === selectedSkin.value?.cape_id)
		if (overrideCape) {
			return overrideCape
		}
	}
	return undefined
})

const skinTexture = computedAsync(async () => {
	const skin = selectedSkin.value
	if (skin?.texture) {
		try {
			return await get_normalized_skin_texture(skin)
		} catch (error) {
			if (skin.texture.startsWith('data:image/')) {
				return skin.texture
			}

			handleError(error as Error)
			return ''
		}
	} else {
		return ''
	}
})
const capeTexture = computed(() => currentCape.value?.texture)
const skinVariant = computed(() => selectedSkin.value?.variant)
const skinNametag = computed(() => (appSettings.hideNametagSkinsPage ? undefined : username.value))
const isSkinManagementReadOnly = computed(
	() =>
		!!currentUser.value &&
		(offline.value || (authServerQuery.isError.value && !authServerQuery.isLoading.value)),
)
const hasPendingSkinChange = computed(
	() => !skinsMatch(selectedSkin.value, originalSelectedSkin.value),
)

let userCheckInterval: number | null = null
let pendingSkinRefreshTimeout: number | null = null
let isUnmounted = false

async function loadCapes() {
	try {
		capes.value = (await get_available_capes()) ?? []
	} catch (error) {
		if (currentUser.value && error instanceof Error) {
			handleError(error)
		}
	}
}

async function loadSkins() {
	try {
		const loadedSkins = (await get_available_skins()) ?? []
		const loadedEquippedSkin = loadedSkins.find((s) => s.is_equipped)
		const locallyKnownEquippedSkin =
			originalSelectedSkin.value &&
			(loadedSkins.find((skin) => skinsMatch(skin, originalSelectedSkin.value)) ??
				(originalSelectedSkin.value.texture.startsWith('data:image/')
					? originalSelectedSkin.value
					: undefined))
		const shouldPreserveKnownEquippedSkin =
			isSkinManagementReadOnly.value &&
			locallyKnownEquippedSkin &&
			!skinsMatch(loadedEquippedSkin, locallyKnownEquippedSkin)

		skins.value =
			shouldPreserveKnownEquippedSkin && locallyKnownEquippedSkin
				? mergeEquippedSkin(loadedSkins, locallyKnownEquippedSkin)
				: loadedSkins
		selectedSkin.value = skins.value.find((s) => s.is_equipped) ?? null
		originalSelectedSkin.value = selectedSkin.value
	} catch (error) {
		if (currentUser.value && error instanceof Error) {
			handleError(error)
		}
	}
}

function mergeEquippedSkin(list: Skin[], equippedSkin: Skin) {
	let foundEquippedSkin = false
	const mergedSkins = list.map((skin) => {
		const isEquipped = skinsMatch(skin, equippedSkin)
		foundEquippedSkin ||= isEquipped

		return {
			...skin,
			is_equipped: isEquipped,
		}
	})

	if (!foundEquippedSkin) {
		mergedSkins.unshift({
			...equippedSkin,
			is_equipped: true,
		})
	}

	return mergedSkins
}

function skinsMatch(a?: Skin | null, b?: Skin | null) {
	return (
		a?.source === b?.source &&
		a?.texture_key === b?.texture_key &&
		a?.variant === b?.variant &&
		(a?.cape_id ?? null) === (b?.cape_id ?? null)
	)
}

function skinsMatchIgnoringSource(a?: Skin | null, b?: Skin | null) {
	return (
		a?.texture_key === b?.texture_key &&
		a?.variant === b?.variant &&
		(a?.cape_id ?? null) === (b?.cape_id ?? null)
	)
}

function getErrorMessage(error: unknown) {
	if (error instanceof Error) return error.message
	if (
		typeof error === 'object' &&
		error !== null &&
		'message' in error &&
		typeof error.message === 'string'
	) {
		return error.message
	}
	return String(error)
}

function isMinecraftSkinRateLimitError(error: unknown) {
	const message = getErrorMessage(error)
	return message.includes('429 Too Many Requests') || message.includes('client error (429')
}

function resetSelectedSkin() {
	selectedSkin.value =
		skins.value.find((skin) => skinsMatch(skin, originalSelectedSkin.value)) ??
		originalSelectedSkin.value
}

function setLocallyEquippedSkin(skinToApply: Skin) {
	skins.value = skins.value.map((skin) => ({
		...skin,
		is_equipped: skinsMatch(skin, skinToApply),
	}))
	originalSelectedSkin.value =
		skins.value.find((skin) => skinsMatch(skin, skinToApply)) ?? skinToApply
	selectedSkin.value = originalSelectedSkin.value
	void minecraftAccounts.value?.setEquippedSkin(originalSelectedSkin.value)
}

function insertLocalSkin(savedSkin: Skin) {
	const firstNonCustomSkinIndex = skins.value.findIndex((skin) => skin.source !== 'custom')

	if (firstNonCustomSkinIndex === -1) {
		skins.value = [...skins.value, savedSkin]
		return
	}

	const nextSkins = [...skins.value]
	nextSkins.splice(firstNonCustomSkinIndex, 0, savedSkin)
	skins.value = nextSkins
}

function updateLocalSkin(savedSkin: Skin, applied: boolean, previousSkin?: Skin) {
	let foundSkin = false
	const replacesSelectedSkin =
		selectedSkin.value?.texture_key === savedSkin.texture_key ||
		(previousSkin ? skinsMatch(selectedSkin.value, previousSkin) : false)
	const replacesOriginalSkin =
		originalSelectedSkin.value?.texture_key === savedSkin.texture_key ||
		(previousSkin ? skinsMatch(originalSelectedSkin.value, previousSkin) : false)

	skins.value = skins.value.map((skin) => {
		const isUpdatedSkin = skin.texture_key === savedSkin.texture_key
		const isPreviousSkin = previousSkin && skinsMatch(skin, previousSkin)

		if (isUpdatedSkin || isPreviousSkin) {
			foundSkin = true
			return {
				...savedSkin,
				is_equipped: applied || savedSkin.is_equipped,
			}
		}

		return {
			...skin,
			is_equipped: applied ? false : skin.is_equipped,
		}
	})

	if (!foundSkin) {
		insertLocalSkin({
			...savedSkin,
			is_equipped: applied || savedSkin.is_equipped,
		})
	}

	if (applied) {
		const locallyEquippedSkin =
			skins.value.find((skin) => skin.texture_key === savedSkin.texture_key) ?? savedSkin

		originalSelectedSkin.value = locallyEquippedSkin
		selectedSkin.value = locallyEquippedSkin
		void minecraftAccounts.value?.setEquippedSkin(locallyEquippedSkin)
	} else {
		const locallySavedSkin =
			skins.value.find((skin) => skin.texture_key === savedSkin.texture_key) ?? savedSkin

		if (replacesSelectedSkin) {
			selectedSkin.value = locallySavedSkin
		}

		if (replacesOriginalSkin) {
			originalSelectedSkin.value = locallySavedSkin
		}
	}
}

async function preserveExternalSkins(skinsToPersist: Skin[]) {
	const preservedSkins: Skin[] = []

	for (const skin of skinsToPersist) {
		if (skin.source !== 'custom_external') {
			preservedSkins.push(skin)
			continue
		}

		const textureBlob = await normalize_skin_texture(skin.texture)
		const capeId = skin.cape_id ? capes.value.find((cape) => cape.id === skin.cape_id) : undefined
		const savedSkin = await save_custom_skin(skin, textureBlob, skin.variant, capeId, false)
		const preservedSkin: Skin = {
			...savedSkin,
			source: 'custom',
			is_equipped: skin.is_equipped,
		}

		if (skinsMatchIgnoringSource(selectedSkin.value, skin)) {
			selectedSkin.value = preservedSkin
		}

		if (skinsMatchIgnoringSource(originalSelectedSkin.value, skin)) {
			originalSelectedSkin.value = preservedSkin
			void minecraftAccounts.value?.setEquippedSkin(preservedSkin)
		}

		preservedSkins.push(preservedSkin)
	}

	return preservedSkins
}

function schedulePendingSkinRefresh() {
	if (pendingSkinRefreshTimeout !== null) {
		window.clearTimeout(pendingSkinRefreshTimeout)
	}

	const pendingProfileId = currentUserId.value

	pendingSkinRefreshTimeout = window.setTimeout(async () => {
		pendingSkinRefreshTimeout = null

		if (isUnmounted) {
			return
		}

		try {
			if (pendingProfileId) {
				await flush_pending_skin_change_for_profile(pendingProfileId)
			} else {
				await flush_pending_skin_change()
			}
		} catch (error) {
			handleError(error as Error)
			schedulePendingSkinRefresh()
			return
		}

		if (minecraftAccounts.value) {
			await minecraftAccounts.value.refreshValues()
		}

		await loadCapes()
		await loadSkins()
	}, PENDING_SKIN_REFRESH_DELAY_MS)
}

async function applySelectedSkin() {
	const skinToApply = selectedSkin.value
	if (
		!currentUser.value ||
		!skinToApply ||
		!hasPendingSkinChange.value ||
		isApplyingSkin.value ||
		isSkinManagementReadOnly.value
	)
		return

	isApplyingSkin.value = true
	try {
		await equip_skin(skinToApply)
		setLocallyEquippedSkin(skinToApply)
		schedulePendingSkinRefresh()
	} catch (error) {
		if (isMinecraftSkinRateLimitError(error)) {
			notifications.addNotification({
				type: 'error',
				title: formatMessage(messages.rateLimitTitle),
				text: formatMessage(messages.rateLimitText),
			})
		} else {
			handleError(error as Error)
		}
	} finally {
		isApplyingSkin.value = false
	}
}

async function onSkinSaved(options: { applied: boolean; skin?: Skin; previousSkin?: Skin }) {
	if (options.skin) {
		updateLocalSkin(options.skin, options.applied, options.previousSkin)
	}

	if (!options.skin) {
		await loadCapes()
		await loadSkins()
	}

	if (options.applied) {
		schedulePendingSkinRefresh()
	}
}

async function loadCurrentUser() {
	try {
		const defaultId = await get_default_user()
		currentUserId.value = defaultId

		const allAccounts = await users()
		currentUser.value = allAccounts.find((acc) => acc.profile.id === defaultId)
	} catch (e) {
		handleError(e as Error)
		currentUser.value = undefined
		currentUserId.value = undefined
	}
}

async function openAddSkinFileBrowser() {
	if (isSkinManagementReadOnly.value) return

	const path = await open({
		multiple: false,
		directory: false,
		filters: [{ name: 'PNG', extensions: ['png'] }],
	})

	if (typeof path !== 'string') return

	try {
		await processSkinFileBuffer(await get_dragged_skin_data(path))
	} catch (error) {
		handleError(error as Error)
	}
}

function isSkinImageName(name: string) {
	return name.toLowerCase().endsWith('.png')
}

const { isDragging: isDraggingSkinFile, dropTargetProps: skinDropTargetProps } = useFileDropTarget({
	target: skinDropTarget,
	disabled: isSkinManagementReadOnly,
	async onFiles(files) {
		const file = files.find((file) => file.type === 'image/png' || isSkinImageName(file.name))
		if (file) await processSkinFileBuffer(await file.arrayBuffer())
	},
	async onLocalFiles(files) {
		const file = files.find((file) => isSkinImageName(file.path))
		if (file) await processSkinFileBuffer(await get_dragged_skin_data(file.path))
	},
	onError(error) {
		addNotification({
			title: formatMessage(messages.droppedFileErrorTitle),
			text: getErrorMessage(error) || formatMessage(messages.droppedFileErrorText),
			type: 'error',
		})
	},
})

async function processSkinFileBuffer(buffer: Uint8Array | ArrayBuffer) {
	if (isSkinManagementReadOnly.value) return

	const fakeEvent = new MouseEvent('click')
	const originalSkinTexUrl = `data:image/png;base64,` + arrayBufferToBase64(buffer)
	try {
		const skinTextureNormalized = await normalize_skin_texture(originalSkinTexUrl)
		const skinTexUrl: SkinTextureUrl = {
			original: originalSkinTexUrl,
			normalized: `data:image/png;base64,` + arrayBufferToBase64(skinTextureNormalized),
		}
		editSkinModal.value?.showNew(fakeEvent, skinTexUrl)
	} catch (error) {
		handleError(error as Error)
	}
}

watch(
	() => selectedSkin.value?.cape_id,
	() => {},
)

watch(selectedSkin, () => {
	earsFeaturesEnabled.value = true
})

onMounted(() => {
	window.addEventListener('offline', onOffline)
	window.addEventListener('online', onOnline)
	userCheckInterval = window.setInterval(checkUserChanges, 250)
	deleteLegacySkinPreviewStorage()
})

onUnmounted(() => {
	isUnmounted = true
	window.removeEventListener('offline', onOffline)
	window.removeEventListener('online', onOnline)

	if (userCheckInterval !== null) {
		window.clearInterval(userCheckInterval)
	}

	if (pendingSkinRefreshTimeout !== null) {
		window.clearTimeout(pendingSkinRefreshTimeout)
		pendingSkinRefreshTimeout = null
	}
})

function onOffline() {
	offline.value = true
}

function onOnline() {
	offline.value = false
	void authServerQuery.refetch()
}

async function checkUserChanges() {
	try {
		const defaultId = await get_default_user()
		if (defaultId !== currentUserId.value) {
			await minecraftAccounts.value?.refreshValues()
			await loadCurrentUser()
			await loadCapes()
			await loadSkins()
		}
	} catch (error) {
		if (currentUser.value && error instanceof Error) {
			handleError(error)
		}
	}
}

await Promise.all([loadCapes(), loadCurrentUser()])
await loadSkins()
</script>

<template>
	<EditSkinModal
		ref="editSkinModal"
		:capes="capes"
		:demo="!currentUser"
		@saved="onSkinSaved"
		@deleted="() => loadSkins()"
	/>

	<div
		ref="skinDropTarget"
		class="relative mx-auto box-border flex w-full max-w-6xl flex-col items-center gap-3 px-6 pb-6"
		@dragenter="skinDropTargetProps.onDragenter"
		@dragover="skinDropTargetProps.onDragover"
		@dragleave="skinDropTargetProps.onDragleave"
		@drop="skinDropTargetProps.onDrop"
	>
		<div class="nerinth-skin-preview w-full max-w-4xl">
			<SkinPreviewRenderer
				:cape-src="capeTexture"
				:texture-src="skinTexture || ''"
				:ears-texture-src="selectedSkin?.texture"
				:ears-loader="getSkinEars"
				:variant="skinVariant"
				:nametag="skinNametag"
				:initial-rotation="Math.PI / 8"
				:fit-padding="{
					top: skinNametag || hasPendingSkinChange ? 0.18 : 0.075,
					right: 0.08,
					bottom: 0.075,
					left: 0.08,
				}"
				:ears-enabled="earsFeaturesEnabled"
				@ears-features-detected="selectedSkinHasEarsFeatures = $event"
			>
				<template v-if="hasPendingSkinChange" #nametag-badge>
					<div
						class="flex items-center justify-center gap-1.5 rounded-full border border-surface-5 bg-surface-3 px-3 py-1 text-base font-semibold leading-6 text-contrast"
					>
						<EyeIcon class="size-5 shrink-0" />
						{{ formatMessage(messages.previewingBadge) }}
					</div>
				</template>
			</SkinPreviewRenderer>
		</div>
		<div
			class="skin-preview-subtitle nerinth-skin-chrome flex w-full max-w-md flex-col items-center gap-4"
			:class="{ 'has-ears-features': selectedSkinHasEarsFeatures }"
		>
			<div
				v-if="hasPendingSkinChange"
				class="skin-preview-actions flex w-full items-center justify-center gap-1.5"
				:class="selectedSkinHasEarsFeatures ? 'flex-nowrap' : 'flex-wrap'"
			>
				<Button
					v-tooltip="
						selectedSkinHasEarsFeatures ? formatMessage(commonMessages.resetButton) : undefined
					"
					type="base"
					size="lg"
					class="skin-preview-action-button"
					:disabled="isApplyingSkin || isSkinManagementReadOnly"
					:aria-label="formatMessage(commonMessages.resetButton)"
					@click="resetSelectedSkin"
				>
					<RotateCounterClockwiseIcon />
					<span class="skin-preview-action-label">
						{{ formatMessage(commonMessages.resetButton) }}
					</span>
				</Button>
				<Button
					v-tooltip="
						!currentUser
							? formatMessage(messages.demoApplyTooltip)
							: selectedSkinHasEarsFeatures
								? formatMessage(messages.applyButton)
								: undefined
					"
					type="colored"
					color="brand"
					size="lg"
					class="skin-preview-action-button"
					:disabled="!currentUser || isApplyingSkin || isSkinManagementReadOnly"
					:aria-label="formatMessage(messages.applyButton)"
					@click="applySelectedSkin"
				>
					<SpinnerIcon v-if="isApplyingSkin" class="animate-spin" />
					<CheckIcon v-else />
					<span class="skin-preview-action-label">
						{{ formatMessage(messages.applyButton) }}
					</span>
				</Button>
			</div>
			<div class="flex flex-wrap justify-center gap-2">
				<Button
					type="outlined"
					size="lg"
					:disabled="!selectedSkin || isSkinManagementReadOnly"
					@click="(e: MouseEvent) => selectedSkin && editSkinModal?.show(e, selectedSkin)"
				>
					<EditIcon aria-hidden="true" />
					{{ formatMessage(messages.editSkinButton) }}
				</Button>
				<Button
					type="base"
					size="lg"
					:disabled="isSkinManagementReadOnly"
					@click="openAddSkinFileBrowser"
				>
					<PlusIcon aria-hidden="true" />
					{{ formatMessage(skinMessages.addSkin) }}
				</Button>
			</div>

			<div
				v-if="selectedSkinHasEarsFeatures"
				class="ears-feature-notice box-border flex w-full max-w-[340px] items-center justify-center gap-1.5 px-2"
			>
				<div class="ears-feature-copy flex min-w-0 flex-1 items-center gap-1.5">
					<img
						:src="EarsModIcon"
						alt=""
						class="size-10 shrink-0 rounded-[7px] border border-surface-5 object-cover"
					/>
					<p
						class="ears-feature-description m-0 min-w-0 flex-1 text-sm font-medium leading-5 text-primary"
					>
						{{ earsFeatureNoticeParts.before
						}}<router-link
							v-if="earsFeatureNoticeParts.hasEarsLink"
							to="/project/mfzaZK3Z"
							class="text-inherit underline"
							>Ears</router-link
						>{{ earsFeatureNoticeParts.after }}
					</p>
					<router-link
						to="/project/mfzaZK3Z"
						class="ears-feature-compact-label hidden min-w-0 flex-1 text-sm font-medium leading-5 text-primary underline"
						>Ears</router-link
					>
				</div>
				<Button
					type="outlined"
					size="lg"
					class="ears-feature-toggle-button shadow-md"
					:aria-pressed="earsFeaturesEnabled"
					:aria-label="
						formatMessage(
							earsFeaturesEnabled ? messages.toggleEarsFeaturesOff : messages.toggleEarsFeaturesOn,
						)
					"
					@click="earsFeaturesEnabled = !earsFeaturesEnabled"
				>
					{{
						formatMessage(
							earsFeaturesEnabled ? messages.toggleEarsFeaturesOff : messages.toggleEarsFeaturesOn,
						)
					}}
				</Button>
				<Toggle
					v-model="earsFeaturesEnabled"
					v-tooltip="
						formatMessage(
							earsFeaturesEnabled ? messages.toggleEarsFeaturesOff : messages.toggleEarsFeaturesOn,
						)
					"
					small
					class="ears-feature-toggle-switch"
				/>
			</div>
		</div>

		<div
			v-if="isDraggingSkinFile"
			class="nerinth-skin-chrome pointer-events-none absolute inset-3 z-10 flex items-center justify-center rounded-[20px] border-2 border-dashed border-brand bg-surface-1/80"
		>
			<div class="flex flex-col items-center gap-2 text-contrast">
				<UploadIcon class="size-12" />
				<p class="m-0 text-xl font-semibold">{{ formatMessage(messages.dropToAddSkin) }}</p>
			</div>
		</div>
	</div>
</template>

<style scoped>
.skin-preview-subtitle {
	container-type: inline-size;
}

.ears-feature-toggle-switch {
	display: none;
}

@container (max-width: 300px) {
	.skin-preview-subtitle {
		gap: 0.75rem;
	}

	.has-ears-features .skin-preview-action-button {
		padding-left: 0 !important;
		padding-right: 0 !important;
		width: 2.5rem;
	}

	.has-ears-features .skin-preview-action-label {
		display: none;
	}

	.ears-feature-toggle-button {
		display: none !important;
	}

	.ears-feature-notice {
		padding-left: 0;
		padding-right: 0;
	}

	.ears-feature-description {
		display: none;
	}

	.ears-feature-compact-label {
		display: block;
	}

	.ears-feature-toggle-switch {
		display: inline-flex;
	}
}

.nerinth-skin-preview {
	height: max(22rem, calc(100dvh - var(--top-bar-height) - 6rem));
}

.nerinth-skin-preview :deep([data-skin-preview-debug='controls']) {
	display: none;
}
</style>
