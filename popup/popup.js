const inpKey = document.getElementById("inpKey");
const inpUrl = document.getElementById("inpUrl");
const toggleEnabled = document.getElementById("toggleEnabled");

// Load settings
chrome.storage.local.get(["apiKey", "providerUrl", "enabled"], (data) => {
  inpKey.value = data.apiKey || "";
  inpUrl.value = data.providerUrl || "";
  toggleEnabled.checked = data.enabled !== false; // default ON
});

document.getElementById("save").addEventListener("click", () => {
  const apiKey = inpKey.value.trim();
  const providerUrl = inpUrl.value.trim();
  chrome.storage.local.set({ apiKey, providerUrl });
});

toggleEnabled.addEventListener("change", () => {
  chrome.storage.local.set({ enabled: toggleEnabled.checked });
});
