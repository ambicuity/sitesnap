export function getExtensionPageUrl(page) {
  return chrome.runtime.getURL(page);
}

export async function openSettingsPage() {
  const url = getExtensionPageUrl('settings.html');
  await chrome.tabs.create({ url });
}

