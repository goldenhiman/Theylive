// content_scripts/youtube.js
(function () {
  console.log("[PropagandaOverlay] Content script loaded");

  // Helper to get all video links - use the user-provided selector as primary
  function getVideoLinks() {
    const selector = "#meta > h3.style-scope.ytd-rich-grid-media";
    const links = Array.from(document.querySelectorAll(selector));
    if (links.length > 0) {
      console.log(
        `[PropagandaOverlay] Found ${links.length} video links using selector: ${selector}`
      );
      return links;
    }
    // Fallback: try previous selectors if needed (optional)
    // ... (keep other selectors as fallback if you want)
    return [];
  }

  // Get thumbnail from a video link or container
  function getThumbnailFromElement(element) {
    // Different strategies to find the thumbnail
    const strategies = [
      // If element is already a thumbnail container
      () =>
        element.tagName === "A" && element.id === "thumbnail"
          ? element.querySelector("img")
          : null,

      // Standard renderer path
      () =>
        element
          .closest("ytd-video-renderer")
          ?.querySelector("ytd-thumbnail img"),

      // Rich item renderer path
      () =>
        element
          .closest("ytd-rich-item-renderer")
          ?.querySelector("ytd-thumbnail img"),

      // Compact video renderer
      () =>
        element
          .closest("ytd-compact-video-renderer")
          ?.querySelector("ytd-thumbnail img"),

      // Grid video renderer
      () =>
        element
          .closest("ytd-grid-video-renderer")
          ?.querySelector("ytd-thumbnail img"),

      // Direct img child
      () => element.querySelector("img"),

      // Generic thumbnail search
      () => {
        const container =
          element.closest('[id="dismissible"]') ||
          element.closest('[id="content"]');
        return container?.querySelector("img");
      },
    ];

    // Try each strategy
    for (const strategy of strategies) {
      const thumbnail = strategy();
      if (thumbnail) return thumbnail;
    }

    return null;
  }

  // Main overlay logic
  async function processOverlays() {
    // Check if extension is enabled
    const { enabled } = await chrome.storage.local.get(["enabled"]);
    if (enabled === false) {
      console.log(
        "[PropagandaOverlay] Extension is disabled. No overlays will be applied."
      );
      return;
    }

    const videoElements = getVideoLinks();
    console.log(
      `[PropagandaOverlay] [processOverlays] Found ${videoElements.length} video elements`
    );
    if (videoElements.length === 0) {
      console.warn(
        "[PropagandaOverlay] [processOverlays] No video elements found. The selector may be incorrect or the page is not ready."
      );
      return;
    }

    // Get titles where possible
    const titles = videoElements.map((el) => {
      if (el.textContent) return el.textContent.trim();
      // Try to find title from aria-label or title attribute
      return (
        el.getAttribute("aria-label") ||
        el.getAttribute("title") ||
        "Unknown Video"
      );
    });
    console.log("[PropagandaOverlay] [processOverlays] Titles:", titles);

    // 2. Get API config from storage
    let apiKey, providerUrl;
    try {
      const storage = await chrome.storage.local.get(["apiKey", "providerUrl"]);
      apiKey = storage.apiKey;
      providerUrl = storage.providerUrl;
      console.log("[PropagandaOverlay] Got API config:", {
        apiKey,
        providerUrl,
      });
      if (!apiKey) {
        console.warn("[PropagandaOverlay] No API key found in storage.");
      }
    } catch (e) {
      console.error(
        "[PropagandaOverlay] Error getting API config from storage:",
        e
      );
    }

    // 3. Send batch request
    let labels = [];
    if (!apiKey) {
      labels = videoElements.map(() => "Propaganda (no API key)");
      console.warn(
        "[PropagandaOverlay] Using fallback labels due to missing API key."
      );
    } else {
      try {
        const url =
          providerUrl || "https://api.groq.com/openai/v1/chat/completions";
        console.log("[PropagandaOverlay] Sending fetch to", url);
        // Prompt without numbers
        const prompt = `You are a brutally honest, psychologically astute analyst. For each YouTube video title I send, dissect the core psychological lever or manipulative tactic at play—don't sugarcoat, don't generalize. Your job is to expose the real emotional hook or propaganda strategy behind the title, using precise, insightful, and sometimes uncomfortable language. Return a single, punchy label (max 5 words) that would make a mindful, self-aware person pause and question their impulse to click. Go beyond surface-level terms like 'clickbait'—diagnose the deeper intent: Is it exploiting fear, tribalism, status anxiety, outrage, nostalgia, existential dread, or manufactured urgency? If the title is genuinely neutral, return 'Neutral'. Only return the label, nothing else. Examples: 'Status Insecurity Trigger', 'Outrage Addiction', 'FOMO Manipulation', 'Doomscrolling Bait', 'Tribal Validation', 'Existential Angst', 'Scarcity Panic', 'Hero Worship', 'Conspiracy Seduction', 'Nostalgia Exploitation', 'Authority Deference', 'Escapism Lure', 'Curiosity Exploit', 'Moral Panic', 'Shame Induction', 'Envy Stimulation', 'Fearmongering', 'Validation Seeking', 'Echo Chamber Reinforcement', 'Shock Addiction', 'Neutral'.\n\nTITLES:\n${titles.join(
          "\n"
        )}`;
        const response = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "llama-3.3-70b-versatile",
            messages: [{ role: "user", content: prompt }],
            max_tokens: 256,
            temperature: 0.2,
          }),
        });
        console.log(
          "[PropagandaOverlay] API response status:",
          response.status
        );
        const data = await response.json();
        console.log("[PropagandaOverlay] API response data:", data);
        if (!data.choices || !Array.isArray(data.choices)) {
          throw new Error("API response missing choices array");
        }
        // Parse the response: expect one label per line, remove any leading numbers or punctuation
        const content = data.choices[0].message.content.trim();
        labels = content
          .split(/\r?\n/)
          .map((l) => l.replace(/^\s*\d+\.?\s*/, "").trim())
          .filter(Boolean);
        // If not enough labels, fill with fallback
        while (labels.length < videoElements.length) labels.push("None");
      } catch (e) {
        console.error("[PropagandaOverlay] Error fetching labels from API:", e);
        labels = videoElements.map(() => "Propaganda (API error)");
      }
    }

    // 4. Apply overlays
    let overlaysApplied = 0;
    videoElements.forEach((element, i) => {
      try {
        const thumb = getThumbnailFromElement(element);
        if (!thumb) {
          console.warn(
            `[PropagandaOverlay] No thumbnail found for element at index ${i}`
          );
          console.log(
            `[PropagandaOverlay] Element HTML: ${element.outerHTML.substring(
              0,
              150
            )}...`
          );
          return;
        }
        // Find the <a id="thumbnail"> container
        const thumbLink = thumb.closest("a#thumbnail");
        if (!thumbLink) {
          console.warn(
            `[PropagandaOverlay] No <a id='thumbnail'> container found for element at index ${i}`
          );
          return;
        }
        if (thumbLink.querySelector(".propaganda-overlay")) {
          console.log(
            `[PropagandaOverlay] Overlay already exists for element at index ${i}`
          );
          return;
        }
        // Style the container
        thumbLink.style.position = "relative";
        thumbLink.style.zIndex = "10000";
        thumbLink.style.isolation = "isolate";

        // Create and apply overlay
        const overlay = document.createElement("div");
        overlay.className = "propaganda-overlay";
        overlay.textContent = labels[i] || "Propaganda";
        overlay.setAttribute("aria-label", "Propaganda label overlay");
        overlay.style.position = "absolute";
        overlay.style.top = "0";
        overlay.style.left = "0";
        overlay.style.width = "100%";
        overlay.style.height = "100%";
        overlay.style.display = "flex";
        overlay.style.alignItems = "center";
        overlay.style.justifyContent = "center";
        overlay.style.background = "black";
        overlay.style.color = "white";
        overlay.style.fontSize = "24px";
        overlay.style.fontWeight = "600";
        overlay.style.fontFamily = "inherit, sans-serif";
        overlay.style.textAlign = "center";
        overlay.style.opacity = "1";
        overlay.style.borderRadius = "0px";
        overlay.style.transition = "opacity 0.3s ease";
        overlay.style.zIndex = "10001";
        overlay.style.cursor = "pointer";
        overlay.style.lineHeight = "1.1";
        overlay.style.padding = "0 8px";
        overlay.style.pointerEvents = "none";
        overlay.style.textShadow = "0 2px 8px rgba(0,0,0,0.7)";
        overlay.style.background = "black";
        overlay.style.boxShadow = "none";
        overlay.style.backgroundClip = "padding-box";

        // Insert as LAST child of the <a id="thumbnail">
        thumbLink.appendChild(overlay);
        overlaysApplied++;
        console.log(
          `[PropagandaOverlay] Overlay applied for element at index ${i}`
        );
      } catch (e) {
        console.error(
          `[PropagandaOverlay] Error applying overlay for element at index ${i}:`,
          e
        );
      }
    });

    console.log(
      `[PropagandaOverlay] Applied ${overlaysApplied} overlays out of ${videoElements.length} video elements`
    );
  }

  // Wait for at least one video to appear, then process overlays
  function waitForVideosAndProcess() {
    let attempts = 0;
    const maxAttempts = 20; // Maximum number of attempts (20 seconds total)

    const check = () => {
      const links = getVideoLinks();
      if (links.length > 0) {
        console.log(
          "[PropagandaOverlay] Videos detected, running overlay logic."
        );
        processOverlays();
        observeForNewVideos();
      } else {
        attempts++;
        if (attempts >= maxAttempts) {
          console.warn(
            `[PropagandaOverlay] No videos found after ${maxAttempts} attempts. The page might be using a different structure.`
          );
          // Try a different approach - wait for full page load plus buffer
          setTimeout(() => {
            console.log("[PropagandaOverlay] Last attempt after timeout...");
            processOverlays();
            observeForNewVideos();
          }, 3000);
        } else {
          console.log(
            `[PropagandaOverlay] Waiting for videos to appear... (attempt ${attempts}/${maxAttempts})`
          );
          setTimeout(check, 1000);
        }
      }
    };

    // Wait for page to be fully loaded first
    if (document.readyState === "complete") {
      check();
    } else {
      console.log("[PropagandaOverlay] Waiting for page to fully load...");
      window.addEventListener("load", () => {
        console.log(
          "[PropagandaOverlay] Page fully loaded, starting detection."
        );
        setTimeout(check, 1000); // Give a second for dynamic content
      });
    }
  }

  // Observe for new videos (infinite scroll)
  function observeForNewVideos() {
    const observer = new MutationObserver((mutations) => {
      let shouldProcess = false;

      for (const mutation of mutations) {
        if (mutation.addedNodes && mutation.addedNodes.length > 0) {
          for (const node of mutation.addedNodes) {
            if (node.nodeType === 1) {
              const nodeName = node.nodeName.toLowerCase();
              // Check for various YouTube container elements
              if (
                nodeName.includes("ytd-") ||
                node.querySelector("ytd-thumbnail") ||
                node.querySelector("a#video-title")
              ) {
                shouldProcess = true;
                break;
              }
            }
          }
        }
        if (shouldProcess) break;
      }

      if (shouldProcess) {
        console.log(
          "[PropagandaOverlay] New video elements detected, re-running overlay logic."
        );
        setTimeout(processOverlays, 500); // Small delay to let elements render fully
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
    console.log("[PropagandaOverlay] MutationObserver set up for new videos.");
  }

  function injectOverlayCSS() {
    if (document.getElementById("propaganda-overlay-style")) return;
    const style = document.createElement("style");
    style.id = "propaganda-overlay-style";
    style.textContent = `
      ytd-thumbnail.ytd-rich-grid-media::before,
      ytd-playlist-thumbnail.ytd-rich-grid-media::before {
        padding-top: 0 !important;
      }
    `;
    document.head.appendChild(style);
  }

  // New: Only run logic if extension is enabled
  async function initIfEnabled() {
    try {
      const { enabled } = await chrome.storage.local.get(["enabled"]);
      if (enabled === false) {
        console.log(
          "[PropagandaOverlay] Extension is toggled off. No logic will run."
        );
        return;
      }
      injectOverlayCSS();
      waitForVideosAndProcess();
    } catch (e) {
      console.error("[PropagandaOverlay] Error checking enabled state:", e);
    }
  }

  // Run the new init function
  initIfEnabled();
})();
